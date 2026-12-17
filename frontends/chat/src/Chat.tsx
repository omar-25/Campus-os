import { useSession, type Session } from '@campus-os/web-session';
import { MessageSquare, Plus, RefreshCw, Users } from 'lucide-react';
import { useCallback, useState, type SubmitEvent } from 'react';
import { Link, NavLink, useNavigate, useParams } from 'react-router';
import { api, errorMessage, type Room } from './api';
import { Loading, LoadError } from './components/LoadState';
import { Conversation } from './Conversation';
import { MySubgroupRequests } from './SubgroupRequests';
import type { SubgroupRequestUpdate } from './use-room-chat';
import { useLoad } from './use-load';

function roomPath(room: Room) {
  return `/rooms/${room._id}`;
}

async function loadDirectory(token: string) {
  const [enrollment, rooms, available] = await Promise.all([
    api.courses(token),
    api.rooms(token),
    api.availableRooms(token),
  ]);
  return { courses: enrollment.courses, rooms, available };
}

export function Chat({ session }: { session: Session }) {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const { withToken } = useSession();
  const isStudent = session.user.roles.includes('student');
  const load = useCallback(
    async (token: string) =>
      isStudent
        ? loadDirectory(token)
        : { courses: [], rooms: await api.rooms(token), available: [] },
    [isStudent],
  );
  const directory = useLoad(load);
  const { reload } = directory;
  const onGranted = useCallback(() => void reload(), [reload]);
  const [joining, setJoining] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [requestRevision, setRequestRevision] = useState(0);
  const [showRequests, setShowRequests] = useState(false);
  const [requestStatus, setRequestStatus] = useState('');
  const [requestParentId, setRequestParentId] = useState<string | null>(null);
  const onRequestUpdated = useCallback(
    (event?: SubgroupRequestUpdate) => {
      setRequestRevision((revision) => revision + 1);
      if (event) setRequestStatus(`A subgroup request was ${event.status}.`);
      if (!event || event.status === 'approved') void reload();
    },
    [reload],
  );

  const joinedRooms = directory.data?.rooms ?? [];
  const courses = directory.data?.courses ?? [];
  const courseRooms = joinedRooms.filter((room) => room.type === 'course');
  const available = directory.data?.available ?? [];
  const directoryRooms = [
    ...available,
    ...courseRooms.filter(
      (room) => !available.some(({ _id }) => _id === room._id),
    ),
  ];
  const assignedSubgroups = joinedRooms.filter(
    (room) =>
      room.type === 'subgroup' &&
      !courseRooms.some(({ _id }) => _id === room.parentRoomId),
  );
  const activeRoom = roomId
    ? joinedRooms.find((room) => room._id === roomId)
    : (courseRooms[0] ?? assignedSubgroups[0]);
  const parent =
    activeRoom?.type === 'course'
      ? activeRoom
      : courseRooms.find((room) => room._id === activeRoom?.parentRoomId);

  const { setData } = directory;
  const onRevoked = useCallback(
    (id: string, reason: 'kicked' | 'deleted') => {
      setRequestParentId((current) => (current === id ? null : current));
      setData(
        (current) =>
          current && {
            ...current,
            rooms: current.rooms.filter((room) => room._id !== id),
            available:
              reason === 'deleted'
                ? current.available.filter((room) => room._id !== id)
                : current.available,
          },
      );
      setJoinError(
        reason === 'deleted'
          ? 'A joined room was deleted.'
          : 'You were removed from a room.',
      );
    },
    [setData],
  );

  function openJoined(room: Room) {
    directory.setData(
      (current) =>
        current && {
          ...current,
          rooms: [...current.rooms.filter(({ _id }) => _id !== room._id), room],
        },
    );
    void navigate(roomPath(room));
  }

  async function joinCourse(courseId: string) {
    setJoining(courseId);
    setJoinError(null);
    try {
      openJoined(await withToken((token) => api.joinCourse(courseId, token)));
    } catch (error) {
      setJoinError(errorMessage(error));
    } finally {
      setJoining(null);
    }
  }

  return (
    <>
      <h1>Chat</h1>
      <div className="chat-layout">
        <section
          className="card chat-directory"
          aria-labelledby="course-rooms-title"
        >
          <div className="chat-admin-heading">
            <h2 id="course-rooms-title">
              {isStudent ? 'Course rooms' : 'Assigned rooms'}
            </h2>
            <button
              className="icon-button"
              aria-label="Refresh rooms"
              type="button"
              onClick={() => void reload()}
              disabled={directory.loading}
            >
              <RefreshCw size={16} aria-hidden />
            </button>
          </div>
          {directory.loading && !directory.data && (
            <Loading label="Loading courses and rooms" />
          )}
          {directory.error && (
            <LoadError
              message={directory.error}
              retry={() => void directory.reload()}
            />
          )}
          {directory.data && (
            <>
              {!courses.length && !joinedRooms.length && (
                <p className="chat-muted">
                  {isStudent
                    ? 'You have no courses available.'
                    : 'No rooms have been assigned to you.'}
                </p>
              )}
              {!!courses.length && !available.length && (
                <p className="chat-muted">
                  No course rooms have been opened yet.
                </p>
              )}
              <ul className="chat-room-list">
                {directoryRooms.map((availableRoom) => {
                  const { courseId } = availableRoom;
                  const isEnrolled = courses.includes(courseId);
                  const room = courseRooms.find(
                    (entry) => entry._id === availableRoom._id,
                  );
                  return (
                    <li key={availableRoom._id}>
                      {room ? (
                        <RoomLink
                          room={room}
                          selected={activeRoom?._id === room._id}
                        />
                      ) : (
                        <div className="chat-join-row">
                          <span>
                            <MessageSquare size={16} aria-hidden />{' '}
                            {availableRoom.name}
                          </span>
                          <button
                            type="button"
                            className="button button-outline chat-small-button"
                            onClick={() => void joinCourse(courseId)}
                            disabled={joining !== null}
                            aria-label={
                              joining === courseId
                                ? `Joining ${courseId}`
                                : `Join ${courseId}`
                            }
                          >
                            {joining === courseId ? 'Joining…' : 'Join'}
                          </button>
                        </div>
                      )}
                      {isStudent && room && (
                        <div className="chat-subgroup-action chat-room-children">
                          <button
                            type="button"
                            className="button button-outline chat-small-button"
                            aria-expanded={requestParentId === room._id}
                            onClick={() =>
                              setRequestParentId(
                                requestParentId === room._id ? null : room._id,
                              )
                            }
                          >
                            <Plus size={16} aria-hidden /> Create subgroup
                          </button>
                          {requestParentId === room._id && (
                            <SubgroupRequestForm
                              key={room._id}
                              parent={room}
                              onCancel={() => setRequestParentId(null)}
                              onRequested={() => {
                                setRequestParentId(null);
                                setRequestStatus('Subgroup request submitted.');
                                setRequestRevision((revision) => revision + 1);
                                setShowRequests(true);
                              }}
                            />
                          )}
                        </div>
                      )}
                      {room && parent?._id === room._id && isEnrolled ? (
                        <Subgroups
                          parent={room}
                          activeRoom={activeRoom}
                          joined={joinedRooms.filter(
                            (child) => child.parentRoomId === room._id,
                          )}
                          onJoined={openJoined}
                          requestRevision={requestRevision}
                        />
                      ) : (
                        room && (
                          <ul className="chat-room-list chat-room-children">
                            {joinedRooms
                              .filter(
                                (child) => child.parentRoomId === room._id,
                              )
                              .map((child) => (
                                <li key={child._id}>
                                  <RoomLink
                                    room={child}
                                    selected={activeRoom?._id === child._id}
                                  />
                                </li>
                              ))}
                          </ul>
                        )
                      )}
                    </li>
                  );
                })}
                {assignedSubgroups.map((room) => (
                  <li key={room._id}>
                    <RoomLink
                      room={room}
                      selected={room._id === activeRoom?._id}
                    />
                  </li>
                ))}
              </ul>
              {joinError && (
                <p className="notice notice-error" role="alert">
                  {joinError}
                </p>
              )}
            </>
          )}
          {isStudent && (
            <>
              <button
                className="button button-outline chat-small-button"
                type="button"
                aria-expanded={showRequests}
                onClick={() => setShowRequests(!showRequests)}
              >
                {showRequests ? 'Hide my requests' : 'View my requests'}
              </button>
              {requestStatus && (
                <p className="notice" role="status">
                  {requestStatus}
                </p>
              )}
              {showRequests && (
                <MySubgroupRequests
                  revision={requestRevision}
                  joined={joinedRooms}
                />
              )}
            </>
          )}
        </section>
        {activeRoom ? (
          <Conversation
            key={activeRoom._id}
            room={activeRoom}
            session={session}
            onRevoked={onRevoked}
            onGranted={onGranted}
            onRequestUpdated={isStudent ? onRequestUpdated : undefined}
          />
        ) : (
          <section
            className="card chat-empty-panel chat-empty-span"
            aria-label="Conversation"
          >
            <Users size={28} aria-hidden />
            {directory.data ? (
              <>
                <h2>
                  {roomId ? 'Room unavailable' : 'No conversation selected'}
                </h2>
                <p>
                  {roomId
                    ? 'Open a room you have joined.'
                    : 'Join a course room to start chatting.'}
                </p>
                {roomId && <Link to="/rooms">Back to course rooms</Link>}
              </>
            ) : (
              <h2>
                {directory.loading ? 'Loading rooms…' : 'Rooms unavailable'}
              </h2>
            )}
          </section>
        )}
      </div>
    </>
  );
}

function RoomLink({ room, selected }: { room: Room; selected: boolean }) {
  const Icon = room.type === 'course' ? MessageSquare : Users;
  return (
    <NavLink
      className={selected ? 'chat-room-link selected' : 'chat-room-link'}
      to={roomPath(room)}
    >
      <Icon size={16} aria-hidden /> {room.name}
    </NavLink>
  );
}

function Subgroups({
  parent,
  activeRoom,
  joined,
  onJoined,
  requestRevision,
}: {
  parent: Room;
  activeRoom: Room | undefined;
  joined: Room[];
  onJoined: (room: Room) => void;
  requestRevision: number;
}) {
  const { withToken } = useSession();
  const load = useCallback(
    (token: string) => api.subgroups(parent._id, token),
    [parent._id],
  );
  const subgroups = useLoad(load, requestRevision);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const available =
    subgroups.data?.filter(
      ({ _id }) => !joined.some((room) => room._id === _id),
    ) ?? [];

  async function join(action: (token: string) => Promise<Room>) {
    setBusy(true);
    setError(null);
    try {
      const room = await withToken(action);
      onJoined(room);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="chat-subgroups chat-room-children"
      aria-labelledby="subgroups-title"
    >
      <div className="chat-subgroup-heading">
        <h2 id="subgroups-title">Subgroups</h2>
      </div>
      {subgroups.loading && <Loading label="Loading subgroups" />}
      {subgroups.error && (
        <LoadError
          message={subgroups.error}
          retry={() => void subgroups.reload()}
        />
      )}
      {subgroups.data && !available.length && !joined.length && (
        <p className="chat-muted">No subgroups yet.</p>
      )}
      <ul className="chat-room-list">
        {joined.map((room) => (
          <li key={room._id}>
            <RoomLink room={room} selected={activeRoom?._id === room._id} />
          </li>
        ))}
        {available.map((room) => (
          <li key={room._id} className="chat-join-row">
            <span>
              <Users size={16} aria-hidden /> {room.name}
            </span>
            <button
              type="button"
              className="button button-outline chat-small-button"
              onClick={() =>
                void join((token) => api.joinSubgroup(room._id, token))
              }
              aria-label={`Join ${room.name}`}
              disabled={busy}
            >
              Join
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function SubgroupRequestForm({
  parent,
  onCancel,
  onRequested,
}: {
  parent: Room;
  onCancel: () => void;
  onRequested: () => void;
}) {
  const { withToken } = useSession();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function requestSubgroup(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await withToken((token) =>
        api.requestSubgroup(
          {
            parentRoomId: parent._id,
            name: name.trim(),
            description: description.trim(),
          },
          token,
        ),
      );
      onRequested();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="chat-subgroup-form"
      aria-label={`Create subgroup in ${parent.name}`}
      onSubmit={(event) => void requestSubgroup(event)}
    >
      <p className="chat-muted">An administrator must approve your request.</p>
      <div className="field">
        <label htmlFor="subgroup-name">Subgroup name</label>
        <input
          id="subgroup-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={100}
          disabled={busy}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="subgroup-description">Description (optional)</label>
        <textarea
          id="subgroup-description"
          value={description}
          rows={3}
          maxLength={500}
          disabled={busy}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
      <div className="chat-actions">
        <button
          className="button chat-small-button"
          disabled={busy || !name.trim()}
        >
          {busy ? 'Submitting…' : 'Submit request'}
        </button>
        <button
          type="button"
          className="button button-outline chat-small-button"
          onClick={onCancel}
          disabled={busy}
        >
          Cancel
        </button>
      </div>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
