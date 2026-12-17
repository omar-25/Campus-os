import { useSession, type Session } from '@campus-os/web-session';
import { MessageSquare, Plus, Settings, Shield, Users } from 'lucide-react';
import { useCallback, useState, type SubmitEvent } from 'react';
import { NavLink, useNavigate, useParams } from 'react-router';
import { api, errorMessage, type Room } from './api';
import { ConfirmAction } from './components/ConfirmAction';
import { Loading, LoadError } from './components/LoadState';
import { Conversation } from './Conversation';
import { useLoad } from './use-load';

export function ManageRooms({ session }: { session: Session }) {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const { withToken } = useSession();
  const rooms = useLoad(api.adminRooms);
  const [creating, setCreating] = useState<'course' | Room | null>(null);
  const [status, setStatus] = useState('');
  const courses = rooms.data?.filter((room) => room.type === 'course') ?? [];
  const selected = roomId
    ? rooms.data?.find((room) => room._id === roomId)
    : courses[0];
  const selectedCourseId =
    selected?.type === 'course' ? selected._id : selected?.parentRoomId;
  const { reload } = rooms;

  const onRevoked = useCallback(
    (id: string, reason: 'kicked' | 'deleted') => {
      if (reason !== 'deleted') return;
      if (roomId === id) void navigate('/manage', { replace: true });
      void reload();
    },
    [roomId, navigate, reload],
  );

  async function create(fields: RoomFields) {
    const saved = await withToken((token) =>
      creating && creating !== 'course'
        ? api.createAdminSubgroup(
            {
              parentRoomId: creating._id,
              name: fields.name,
              description: fields.description,
            },
            token,
          )
        : api.createRoom(fields, token),
    );
    await reload();
    setCreating(null);
    setStatus(
      saved.type === 'subgroup' ? 'Subgroup created.' : 'Course room created.',
    );
    void navigate(`/manage/${saved._id}`);
  }

  async function deleted() {
    setStatus(
      selected?.type === 'subgroup'
        ? 'Subgroup deleted.'
        : 'Course room deleted.',
    );
    void navigate('/manage', { replace: true });
    await reload();
  }

  function roomLink(room: Room) {
    const Icon = room.type === 'course' ? MessageSquare : Users;
    return (
      <NavLink
        className={
          room._id === selected?._id && !creating
            ? 'chat-room-link selected'
            : 'chat-room-link'
        }
        to={`/manage/${room._id}`}
        onClick={() => {
          setCreating(null);
          setStatus('');
        }}
      >
        <Icon size={16} aria-hidden />
        <span>{room.name}</span>
      </NavLink>
    );
  }

  return (
    <>
      <h1>Manage Rooms</h1>
      {status && (
        <p className="notice" role="status">
          {status}
        </p>
      )}
      <div className="chat-layout">
        <section
          className="card chat-directory"
          aria-labelledby="managed-rooms"
        >
          <div className="chat-admin-heading">
            <h2 id="managed-rooms">Rooms</h2>
            <button
              className="button button-outline chat-small-button"
              type="button"
              onClick={() => {
                setCreating('course');
                setStatus('');
              }}
            >
              <Plus size={16} aria-hidden /> Create course room
            </button>
          </div>
          {rooms.loading && !rooms.data && <Loading label="Loading rooms" />}
          {rooms.error && (
            <LoadError message={rooms.error} retry={() => void reload()} />
          )}
          {rooms.data?.length === 0 && <p className="muted">No rooms yet.</p>}
          <ul className="chat-room-list">
            {courses.map((room) => {
              const children =
                rooms.data?.filter(
                  (child) => child.parentRoomId === room._id,
                ) ?? [];
              return (
                <li key={room._id}>
                  {roomLink(room)}
                  {!creating && selectedCourseId === room._id && (
                    <div className="chat-subgroup-action chat-room-children">
                      <button
                        className="button button-outline chat-small-button"
                        type="button"
                        onClick={() => {
                          setCreating(room);
                          setStatus('');
                        }}
                      >
                        <Plus size={16} aria-hidden /> Create subgroup
                      </button>
                    </div>
                  )}
                  {children.length > 0 && (
                    <ul className="chat-room-list chat-room-children">
                      {children.map((child) => (
                        <li key={child._id}>{roomLink(child)}</li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
        {creating ? (
          <section className="card chat-empty-span">
            <h2>
              {creating === 'course'
                ? 'Create course room'
                : `Create subgroup in ${creating.name}`}
            </h2>
            <RoomForm
              key={creating === 'course' ? 'course' : creating._id}
              parent={creating === 'course' ? undefined : creating}
              onSave={create}
              onCancel={() => setCreating(null)}
            />
          </section>
        ) : selected ? (
          <Conversation
            key={selected._id}
            room={selected}
            session={session}
            onRevoked={onRevoked}
            manage
            roomActions={
              <RoomSettings
                room={selected}
                onChange={reload}
                onDelete={deleted}
              />
            }
          />
        ) : (
          <section className="card chat-empty-panel chat-empty-span">
            <Shield size={26} aria-hidden />
            <h2>
              {roomId && rooms.data ? 'Room unavailable' : 'Choose a room'}
            </h2>
            <p>Select a room to read its conversation and manage access.</p>
          </section>
        )}
      </div>
    </>
  );
}

interface RoomFields {
  courseId: string;
  name: string;
  description: string;
}

function RoomForm({
  room,
  parent,
  onSave,
  onCancel,
}: {
  room?: Room;
  parent?: Room;
  onSave: (room: RoomFields) => Promise<void>;
  onCancel?: () => void;
}) {
  const [fields, setFields] = useState({
    courseId: room?.courseId ?? '',
    name: room?.name ?? '',
    description: room?.description ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onSave({
        courseId: fields.courseId.trim(),
        name: fields.name.trim(),
        description: fields.description.trim(),
      });
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void save(event)}>
      <fieldset disabled={busy} className="chat-admin-fields">
        {!room && !parent && (
          <div className="field">
            <label htmlFor="manage-course">Course code</label>
            <input
              id="manage-course"
              maxLength={32}
              required
              pattern="[A-Z][A-Z0-9\-]*"
              value={fields.courseId}
              onChange={(event) =>
                setFields({
                  ...fields,
                  courseId: event.target.value.toUpperCase(),
                })
              }
            />
          </div>
        )}
        <div className="field">
          <label htmlFor="manage-name">
            {parent ? 'Subgroup name' : 'Room name'}
          </label>
          <input
            id="manage-name"
            required
            maxLength={100}
            value={fields.name}
            onChange={(event) =>
              setFields({ ...fields, name: event.target.value })
            }
          />
        </div>
        <div className="field">
          <label htmlFor="manage-description">Description</label>
          <textarea
            id="manage-description"
            maxLength={500}
            rows={3}
            value={fields.description}
            onChange={(event) =>
              setFields({ ...fields, description: event.target.value })
            }
          />
        </div>
        <div className="chat-actions">
          <button className="button" disabled={!fields.name.trim()}>
            {busy
              ? 'Saving…'
              : room
                ? 'Save changes'
                : parent
                  ? 'Create subgroup'
                  : 'Create room'}
          </button>
          {onCancel && (
            <button
              type="button"
              className="button button-outline"
              onClick={onCancel}
            >
              Cancel
            </button>
          )}
        </div>
      </fieldset>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function RoomSettings({
  room,
  onChange,
  onDelete,
}: {
  room: Room;
  onChange: () => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const { withToken } = useSession();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  async function remove() {
    setBusy(true);
    setError('');
    try {
      await withToken((token) =>
        api.deleteRoom(room._id, token, room.type === 'subgroup'),
      );
      await onDelete();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="chat-room-settings">
      <button
        className="icon-button"
        aria-label="Room settings"
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          setConfirm(false);
        }}
        disabled={busy}
      >
        <Settings size={20} aria-hidden />
      </button>
      {open && (
        <section
          className="card chat-settings-panel"
          aria-label="Room settings"
        >
          <h3>Room settings</h3>
          {!confirm && (
            <RoomForm
              room={room}
              onSave={async ({ name, description }) => {
                setStatus('');
                await withToken((token) =>
                  api.editRoom(
                    room._id,
                    { name, description },
                    token,
                    room.type === 'subgroup',
                  ),
                );
                await onChange();
                setStatus('Room details saved.');
              }}
            />
          )}
          {status && (
            <p className="notice" role="status">
              {status}
            </p>
          )}
          {error && (
            <p className="notice notice-error" role="alert">
              {error}
            </p>
          )}
          {confirm ? (
            <ConfirmAction
              title="Confirm delete room"
              action="Delete room"
              busy={busy}
              error={error}
              onCancel={() => setConfirm(false)}
              onConfirm={() => void remove()}
            >
              Permanently delete {room.name}, its{' '}
              {room.type === 'course' ? 'subgroups, ' : ''}messages and
              memberships?
            </ConfirmAction>
          ) : (
            <button
              className="chat-danger-link"
              type="button"
              onClick={() => {
                setConfirm(true);
                setStatus('');
              }}
            >
              Delete room
            </button>
          )}
        </section>
      )}
    </div>
  );
}
