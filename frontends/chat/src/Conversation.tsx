import type { Session } from '@campus-os/web-session';
import { Circle, Send, Trash2, UserRound } from 'lucide-react';
import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type SubmitEvent,
} from 'react';
import { errorMessage, type Room } from './api';
import { ConfirmAction } from './components/ConfirmAction';
import { Loading, LoadError } from './components/LoadState';
import { RoomMembers } from './RoomMembers';
import { useRoomChat, type SubgroupRequestUpdate } from './use-room-chat';

const statusLabel = {
  live: 'Live',
  connecting: 'Connecting…',
  offline: 'Offline',
};
const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
});
const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function Conversation({
  room,
  session,
  onRevoked,
  onGranted,
  onRequestUpdated,
  manage = false,
  roomActions,
}: {
  room: Room;
  session: Session;
  onRevoked: (roomId: string, reason: 'kicked' | 'deleted') => void;
  onGranted?: () => void;
  onRequestUpdated?: (event?: SubgroupRequestUpdate) => void;
  manage?: boolean;
  roomActions?: ReactNode;
}) {
  const chat = useRoomChat(
    room._id,
    session.accessToken,
    onRevoked,
    onGranted,
    manage,
    onRequestUpdated,
  );
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const feed = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const isAdmin = session.user.roles.includes('admin');
  const connected = chat.connection === 'live';
  const typingNames = chat.typists
    .filter(({ studentId }) => studentId !== session.user.id)
    .map(
      ({ studentId, displayName }) =>
        displayName ??
        chat.members?.find((member) => member.studentId === studentId)
          ?.displayName ??
        chat.messages.findLast(
          (message) => message.senderId === studentId && message.senderName,
        )?.senderName ??
        studentId,
    );
  const typingLabel =
    typingNames.length === 1
      ? `${typingNames[0]} is typing…`
      : typingNames.length > 1
        ? `${new Intl.ListFormat().format(typingNames)} are typing…`
        : '';

  useLayoutEffect(() => {
    if (follow.current && feed.current)
      feed.current.scrollTop = feed.current.scrollHeight;
  }, [chat.messages]);

  async function send(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || sending || !connected || chat.muted) return;
    setSending(true);
    setSendError(null);
    try {
      follow.current = true;
      await chat.send(content);
      setDraft('');
    } catch (error) {
      setSendError(errorMessage(error));
    } finally {
      setSending(false);
    }
  }

  async function remove(messageId: string) {
    setDeleting(true);
    setDeleteError(null);
    try {
      await chat.deleteMessage(messageId);
      setConfirmation(null);
    } catch (error) {
      setDeleteError(errorMessage(error));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <section
        className="card chat-conversation"
        aria-labelledby="chat-room-title"
      >
        <header className="chat-conversation-head">
          <h2 id="chat-room-title">{room.name}</h2>
          <div className="chat-connection">
            <span className={`chat-status ${chat.connection}`} role="status">
              <Circle size={8} aria-hidden /> {statusLabel[chat.connection]}
            </span>
            {chat.connection === 'offline' && (
              <button
                type="button"
                className="button button-outline chat-small-button"
                onClick={chat.reconnect}
              >
                Reconnect
              </button>
            )}
            {roomActions}
          </div>
        </header>
        {room.description && <p className="chat-muted">{room.description}</p>}
        <div
          className="chat-feed"
          ref={feed}
          onScroll={({ currentTarget }) => {
            follow.current =
              currentTarget.scrollHeight -
                currentTarget.scrollTop -
                currentTarget.clientHeight <
              64;
          }}
        >
          {chat.loading && <Loading label="Loading message history" />}
          {chat.historyError && (
            <LoadError
              message={chat.historyError}
              retry={() => void chat.refresh()}
            />
          )}
          {!chat.loading && !chat.historyError && !chat.messages.length && (
            <p className="chat-muted chat-empty-history">No messages yet.</p>
          )}
          <ol
            className="chat-messages"
            aria-label="Messages"
            aria-live="polite"
          >
            {chat.messages.map((message) => {
              const own = message.senderId === session.user.id;
              const name = own
                ? session.user.name
                : (message.senderName ??
                  chat.members?.find(
                    (member) => member.studentId === message.senderId,
                  )?.displayName);
              const date = new Date(message.createdAt);
              return (
                <li
                  className={own ? 'chat-message own' : 'chat-message'}
                  key={message._id}
                >
                  <span className="chat-avatar" aria-hidden>
                    {name ? (
                      name.trim().slice(0, 1).toLocaleUpperCase()
                    ) : (
                      <UserRound size={17} />
                    )}
                  </span>
                  <div className="chat-message-body">
                    <div className="chat-message-meta">
                      {own && <span>You,</span>}
                      <strong>{name ?? `${message.senderId},`}</strong>
                      <time
                        dateTime={message.createdAt}
                        title={dateTimeFormat.format(date)}
                      >
                        {timeFormat.format(date)}
                      </time>
                    </div>
                    <p className="chat-bubble">{message.content}</p>
                    {confirmation === message._id && (
                      <ConfirmAction
                        title="Confirm message deletion"
                        action={deleting ? 'Deleting…' : 'Delete'}
                        busy={deleting}
                        error={deleteError}
                        onCancel={() => setConfirmation(null)}
                        onConfirm={() => void remove(message._id)}
                      >
                        Delete this message?
                      </ConfirmAction>
                    )}
                  </div>
                  {(own || isAdmin) && (
                    <button
                      type="button"
                      className="icon-button chat-delete"
                      aria-label="Delete message"
                      title="Delete message"
                      disabled={deleting}
                      onClick={() => {
                        setConfirmation(message._id);
                        setDeleteError(null);
                      }}
                    >
                      <Trash2 size={16} aria-hidden />
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
        {(chat.socketError || sendError) && (
          <p className="notice notice-error" role="alert">
            {chat.socketError ?? sendError}
          </p>
        )}
        {chat.muted && (
          <p className="notice" role="status">
            You are muted in this room. You can still read messages.
          </p>
        )}
        <p className="chat-muted chat-typing" role="status">
          {typingLabel}
        </p>
        <form
          className="chat-composer field"
          onSubmit={(event) => void send(event)}
        >
          <input
            aria-label="Write a message"
            placeholder="Write a message"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              chat.updateTyping(event.target.value);
            }}
            maxLength={2000}
            readOnly={sending || chat.muted}
            required
          />
          <button
            className="button"
            disabled={!connected || !draft.trim() || sending || chat.muted}
          >
            <Send size={16} aria-hidden /> {sending ? 'Sending…' : 'Send'}
          </button>
        </form>
      </section>
      <RoomMembers
        roomId={room._id}
        liveMembers={chat.members}
        manage={manage}
        session={session}
      />
    </>
  );
}
