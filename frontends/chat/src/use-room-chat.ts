import { useSession } from '@campus-os/web-session';
import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  ApiError,
  api,
  errorMessage,
  type Message,
  type MessageDeletion,
  type RoomMember,
} from './api';

interface Typist {
  studentId: string;
  displayName?: string;
}

export interface SubgroupRequestUpdate {
  requestId: string;
  status: 'approved' | 'rejected';
}

interface RoomAcknowledgment {
  success: true;
  roomId: string;
  muted: boolean;
  members?: RoomMember[];
  typing?: Typist[];
}

interface SendAcknowledgment {
  success: true;
  messageId: string;
}

interface ServerEvents {
  connected: (user: { studentId: string }) => void;
  newMessage: (message: Message) => void;
  roomTypingChanged: (
    event: Typist & { roomId: string; typing: boolean },
  ) => void;
  subgroupRequestUpdated: (event: SubgroupRequestUpdate) => void;
  roomSubgroupsChanged: (event: { parentRoomId: string }) => void;
  messageDeleted: (deletion: MessageDeletion) => void;
  roomMuteChanged: (event: { roomId: string; muted: boolean }) => void;
  roomMembersChanged: (event: {
    roomId: string;
    members: RoomMember[];
  }) => void;
  roomPresenceChanged: (event: {
    roomId: string;
    studentId: string;
    online: boolean;
  }) => void;
  roomAccessGranted: (event: { roomId: string }) => void;
  roomAccessRevoked: (event: {
    roomId: string;
    reason: 'kicked' | 'deleted';
  }) => void;
  exception: (error: { message?: unknown }) => void;
}

interface ClientEvents {
  typingStart: (room: { roomId: string }) => void;
  typingStop: (room: { roomId: string }) => void;
  joinRoom: (
    room: { roomId: string },
    acknowledge: (result: RoomAcknowledgment) => void,
  ) => void;
  leaveRoom: (
    room: { roomId: string },
    acknowledge?: (result: RoomAcknowledgment) => void,
  ) => void;
  sendMessage: (
    message: { roomId: string; content: string },
    acknowledge: (result: SendAcknowledgment) => void,
  ) => void;
}

type ChatSocket = Socket<ServerEvents, ClientEvents>;
type Connection = 'connecting' | 'live' | 'offline';
const SOCKET_URL =
  import.meta.env.VITE_CHAT_SOCKET_URL ?? 'http://localhost:4002';
const ACK_TIMEOUT = 5000;

function messageList(messages: Iterable<Message>) {
  return Array.from(messages).sort(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) || a._id.localeCompare(b._id),
  );
}

export function useRoomChat(
  roomId: string,
  accessToken: string,
  onRevoked: (roomId: string, reason: 'kicked' | 'deleted') => void,
  onGranted?: () => void,
  manage = false,
  onRequestUpdated?: (event?: SubgroupRequestUpdate) => void,
) {
  const { withToken } = useSession();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [socketError, setSocketError] = useState<string | null>(null);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [muted, setMuted] = useState(false);
  const [members, setMembers] = useState<RoomMember[] | null>(null);
  const [typists, setTypists] = useState<Typist[]>([]);
  const socket = useRef<ChatSocket>(null);
  const joined = useRef(false);
  const typingInput = useRef<{
    nextStart: number;
    timeout: ReturnType<typeof setTimeout>;
    refresh?: ReturnType<typeof setTimeout>;
  } | null>(null);
  const deleted = useRef(new Set<string>());
  const historyRequest = useRef<{ received: Map<string, Message> } | null>(
    null,
  );

  const refresh = useCallback(async () => {
    const call = { received: new Map<string, Message>() };
    historyRequest.current = call;
    setHistoryError(null);
    try {
      const history = await withToken((token) =>
        manage ? api.adminMessages(roomId, token) : api.messages(roomId, token),
      );
      if (historyRequest.current !== call) return;
      const reconciled = new Map(
        history.map((message) => [message._id, message]),
      );
      for (const [id, message] of call.received) reconciled.set(id, message);
      for (const id of deleted.current) reconciled.delete(id);
      setMessages(messageList(reconciled.values()));
    } catch (error) {
      if (historyRequest.current === call) {
        if (
          error instanceof ApiError &&
          [401, 403, 404].includes(error.status)
        ) {
          setMessages([]);
        }
        setHistoryError(errorMessage(error));
      }
    } finally {
      if (historyRequest.current === call) {
        historyRequest.current = null;
        setLoading(false);
      }
    }
  }, [roomId, withToken, manage]);

  const remove = useCallback(
    ({ messageId, roomId: deletedFrom }: MessageDeletion) => {
      if (deletedFrom !== roomId) return;
      deleted.current.add(messageId);
      setMessages((current) => current.filter(({ _id }) => _id !== messageId));
    },
    [roomId],
  );

  const stopTyping = useCallback(() => {
    if (!typingInput.current) return;
    clearTimeout(typingInput.current.timeout);
    clearTimeout(typingInput.current.refresh);
    typingInput.current = null;
    if (socket.current?.connected && joined.current) {
      socket.current.emit('typingStop', { roomId });
    }
  }, [roomId]);

  useEffect(() => {
    void refresh();
    return () => {
      historyRequest.current = null;
    };
  }, [refresh]);

  useEffect(() => {
    const client: ChatSocket = io(SOCKET_URL, {
      transports: ['websocket'],
      auth: { token: accessToken },
      autoConnect: false,
      forceNew: true,
    });
    socket.current = client;
    let active = true;
    let joinAttempt = 0;
    let muteRevision = 0;
    let rosterRevision = 0;
    const presence = new Map<string, boolean>();
    const typingDuringJoin = new Map<string, Typist | null>();
    let hasJoined = false;
    let revoked = false;

    async function onAuthenticated() {
      const attempt = ++joinAttempt;
      const revision = muteRevision;
      const roster = rosterRevision;
      presence.clear();
      typingDuringJoin.clear();
      setConnection('connecting');
      setSocketError(null);
      try {
        const result: RoomAcknowledgment = await client
          .timeout(ACK_TIMEOUT)
          .emitWithAck('joinRoom', { roomId });
        if (!active || attempt !== joinAttempt || !client.connected) return;
        if (!result?.success || result.roomId !== roomId)
          throw new Error('Room join was declined');
        revoked = false;
        joined.current = true;
        if (revision === muteRevision) setMuted(result.muted === true);
        if (roster === rosterRevision && result.members) {
          setMembers(
            result.members.map((member) => ({
              ...member,
              online: presence.get(member.studentId) ?? member.online,
            })),
          );
        }
        const initial = new Map(
          result.typing?.map((entry) => [entry.studentId, entry]),
        );
        for (const [id, entry] of typingDuringJoin) {
          if (entry) initial.set(id, entry);
          else initial.delete(id);
        }
        typingDuringJoin.clear();
        setTypists([...initial.values()]);
        if (hasJoined) onRequestUpdated?.();
        hasJoined = true;
        setConnection('live');
        void refresh();
      } catch {
        if (active && attempt === joinAttempt) {
          setConnection('offline');
          setSocketError(
            (error) => error ?? 'Could not join the live conversation.',
          );
        }
      }
    }

    function onOffline() {
      joinAttempt += 1;
      joined.current = false;
      stopTyping();
      setTypists([]);
      setMembers(null);
      setConnection('offline');
    }

    function onMessage(message: Message) {
      if (
        revoked ||
        message.roomId !== roomId ||
        deleted.current.has(message._id)
      )
        return;
      historyRequest.current?.received.set(message._id, message);
      setMessages((current) =>
        current.some(({ _id }) => _id === message._id)
          ? current
          : messageList([...current, message]),
      );
    }

    function onException({ message }: { message?: unknown }) {
      setSocketError(
        typeof message === 'string'
          ? message
          : 'Chat could not complete that action.',
      );
    }

    client.on('connected', onAuthenticated);
    function onMuted(event: { roomId: string; muted: boolean }) {
      if (event.roomId !== roomId) return;
      muteRevision += 1;
      setMuted(event.muted);
      if (event.muted) stopTyping();
    }

    function onTyping({
      studentId,
      displayName,
      roomId: eventRoomId,
      typing,
    }: Typist & { roomId: string; typing: boolean }) {
      if (revoked || eventRoomId !== roomId) return;
      const entry = { studentId, displayName };
      if (!joined.current) {
        typingDuringJoin.set(studentId, typing ? entry : null);
        return;
      }
      setTypists((current) => {
        const remaining = current.filter(
          (typist) => typist.studentId !== studentId,
        );
        return typing ? [...remaining, entry] : remaining;
      });
    }

    function onSubgroupsChanged({ parentRoomId }: { parentRoomId: string }) {
      if (!revoked && parentRoomId === roomId) onRequestUpdated?.();
    }

    function onRoster(event: { roomId: string; members: RoomMember[] }) {
      if (revoked || event.roomId !== roomId) return;
      rosterRevision += 1;
      setMembers(event.members);
    }

    function onPresence(event: {
      roomId: string;
      studentId: string;
      online: boolean;
    }) {
      if (revoked || event.roomId !== roomId) return;
      presence.set(event.studentId, event.online);
      setMembers(
        (current) =>
          current?.map((member) =>
            member.studentId === event.studentId
              ? { ...member, online: event.online }
              : member,
          ) ?? null,
      );
    }

    function onAccessRevoked(event: {
      roomId: string;
      reason: 'kicked' | 'deleted';
    }) {
      if (event.roomId === roomId) {
        revoked = true;
        onOffline();
        historyRequest.current = null;
        setMessages([]);
      }
      onRevoked(event.roomId, event.reason);
    }

    client.on('newMessage', onMessage);
    client.on('roomTypingChanged', onTyping);
    if (onRequestUpdated) client.on('subgroupRequestUpdated', onRequestUpdated);
    if (onRequestUpdated) client.on('roomSubgroupsChanged', onSubgroupsChanged);
    client.on('messageDeleted', remove);
    client.on('roomMuteChanged', onMuted);
    client.on('roomMembersChanged', onRoster);
    client.on('roomPresenceChanged', onPresence);
    if (onGranted) client.on('roomAccessGranted', onGranted);
    client.on('roomAccessRevoked', onAccessRevoked);
    client.on('exception', onException);
    client.on('connect_error', onOffline);
    client.on('disconnect', onOffline);
    client.connect();

    return () => {
      active = false;
      client.off('connected', onAuthenticated);
      client.off('newMessage', onMessage);
      client.off('roomTypingChanged', onTyping);
      if (onRequestUpdated)
        client.off('subgroupRequestUpdated', onRequestUpdated);
      if (onRequestUpdated)
        client.off('roomSubgroupsChanged', onSubgroupsChanged);
      client.off('messageDeleted', remove);
      client.off('roomMuteChanged', onMuted);
      client.off('roomMembersChanged', onRoster);
      client.off('roomPresenceChanged', onPresence);
      if (onGranted) client.off('roomAccessGranted', onGranted);
      client.off('roomAccessRevoked', onAccessRevoked);
      client.off('exception', onException);
      client.off('connect_error', onOffline);
      client.off('disconnect', onOffline);
      stopTyping();
      if (client.connected) client.emit('leaveRoom', { roomId });
      joined.current = false;
      socket.current = null;
      client.disconnect();
    };
  }, [
    accessToken,
    roomId,
    refresh,
    remove,
    onRevoked,
    onGranted,
    onRequestUpdated,
    stopTyping,
  ]);

  function updateTyping(value: string) {
    if (
      !value.trim() ||
      muted ||
      !socket.current?.connected ||
      !joined.current
    ) {
      stopTyping();
      return;
    }
    const now = Date.now();
    const current = typingInput.current;
    const next = {
      ...current,
      nextStart: current?.nextStart ?? now,
      timeout: setTimeout(stopTyping, 3000),
    };
    clearTimeout(current?.timeout);
    clearTimeout(current?.refresh);
    typingInput.current = next;
    const emit = () => {
      if (
        typingInput.current !== next ||
        !socket.current?.connected ||
        !joined.current
      )
        return;
      socket.current.emit('typingStart', { roomId });
      next.nextStart = Date.now() + 1250;
    };
    if (now >= next.nextStart) emit();
    else next.refresh = setTimeout(emit, next.nextStart - now);
  }

  function reconnect() {
    const client = socket.current;
    if (!client) return;
    client.disconnect();
    setConnection('connecting');
    setSocketError(null);
    client.connect();
  }

  async function send(content: string) {
    if (muted) throw new Error('You are muted in this room.');
    const client = socket.current;
    if (!client?.connected || !joined.current)
      throw new Error('The live connection is offline.');
    stopTyping();
    setSocketError(null);
    try {
      const result = await client
        .timeout(ACK_TIMEOUT)
        .emitWithAck('sendMessage', { roomId, content });
      if (!result?.success || !result.messageId)
        throw new Error('Message not acknowledged');
    } catch {
      if (socket.current === client) void refresh();
      throw new Error(
        'Delivery could not be confirmed. Check the conversation before trying again.',
      );
    }
  }

  async function deleteMessage(messageId: string) {
    remove(await withToken((token) => api.deleteMessage(messageId, token)));
  }

  return {
    messages,
    loading,
    historyError,
    socketError,
    connection,
    muted,
    members,
    typists,
    updateTyping,
    refresh,
    reconnect,
    send,
    deleteMessage,
  };
}
