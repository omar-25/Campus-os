import { useSession, type Session } from '@campus-os/web-session';
import { Ellipsis, UserRoundPlus } from 'lucide-react';
import { useCallback, useState, type SubmitEvent } from 'react';
import { api, errorMessage, type AuthAccount, type RoomMember } from './api';
import { ConfirmAction } from './components/ConfirmAction';
import { LoadError, Loading } from './components/LoadState';
import { useLoad } from './use-load';

export function RoomMembers({
  roomId,
  liveMembers,
  manage,
  session,
}: {
  roomId: string;
  liveMembers: RoomMember[] | null;
  manage: boolean;
  session: Session;
}) {
  const { withToken } = useSession();
  const load = useCallback(
    (token: string) =>
      manage ? api.members(roomId, token) : Promise.resolve(null),
    [manage, roomId],
  );
  const roster = useLoad(load);
  const names = new Map(
    roster.data?.map(({ studentId, displayName }) => [studentId, displayName]),
  );
  const members = liveMembers ?? roster.data;
  const [adding, setAdding] = useState(false);
  const [email, setEmail] = useState('');
  const [account, setAccount] = useState<AuthAccount | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [confirmKick, setConfirmKick] = useState<RoomMember | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  function name(member: RoomMember) {
    return member.studentId === session.user.id
      ? session.user.name
      : (member.displayName ?? names.get(member.studentId) ?? member.studentId);
  }

  async function action(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await work();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function search(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccount(null);
    void action(async () =>
      setAccount(
        await withToken((token) => api.findAccount(email.trim(), token)),
      ),
    );
  }

  return (
    <aside className="card chat-roster" aria-labelledby="chat-members-title">
      <div className="chat-admin-heading">
        <h2 id="chat-members-title">
          Room members{members ? ` · ${members.length}` : ''}
        </h2>
        {manage && (
          <button
            className="button button-outline chat-small-button"
            type="button"
            aria-expanded={adding}
            disabled={busy}
            onClick={() => {
              setAdding(!adding);
              setAccount(null);
              setEmail('');
              setError('');
            }}
          >
            <UserRoundPlus size={16} aria-hidden />{' '}
            {adding ? 'Cancel add member' : 'Add member'}
          </button>
        )}
      </div>
      {adding && (
        <div className="chat-member-form">
          <form onSubmit={search}>
            <div className="field">
              <label htmlFor="chat-account-email">Exact account email</label>
              <input
                id="chat-account-email"
                type="email"
                value={email}
                required
                disabled={busy}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setAccount(null);
                }}
              />
            </div>
            <button
              className="button button-outline chat-small-button"
              disabled={busy}
            >
              Find account
            </button>
          </form>
          {account && (
            <div className="chat-delete-confirmation">
              <strong>{account.name}</strong>
              <p>{account.email}</p>
              <p>Grant this account access to this room?</p>
              <button
                className="button chat-small-button"
                type="button"
                disabled={busy}
                onClick={() =>
                  void action(async () => {
                    await withToken((token) =>
                      api.addMember(roomId, account.id, token),
                    );
                    setAdding(false);
                    setAccount(null);
                    setStatus('Room access granted.');
                    await roster.reload();
                  })
                }
              >
                Grant room access
              </button>
            </div>
          )}
        </div>
      )}
      {status && (
        <p role="status" className="notice">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="notice notice-error">
          {error}
        </p>
      )}
      {!members &&
        (manage && roster.loading ? (
          <Loading label="Loading members" />
        ) : roster.error ? (
          <LoadError
            message={roster.error}
            retry={() => void roster.reload()}
          />
        ) : (
          <p className="chat-muted">Connect to see room members.</p>
        ))}
      {members?.length === 0 && <p className="chat-muted">No members yet.</p>}
      {members &&
        members.length > 0 &&
        [true, false].map((online) => {
          const group = members.filter(
            (member) => (member.online === true) === online,
          );
          return (
            <section
              key={String(online)}
              className="chat-member-group"
              aria-label={online ? 'Online members' : 'Offline members'}
            >
              <h3>
                {online ? 'Online' : 'Offline'} · {group.length}
              </h3>
              <ul className="chat-room-list">
                {group.map((member) => (
                  <li key={member.studentId} className="chat-member-row">
                    <div className="chat-member-line">
                      <span
                        className={`chat-presence-dot${online ? ' online' : ''}`}
                        aria-hidden
                      />
                      <span>
                        {name(member)}
                        {member.muted && (
                          <small className="chat-muted"> · Muted</small>
                        )}
                      </span>
                      {manage && (
                        <button
                          className="icon-button"
                          type="button"
                          aria-label={`Actions for ${name(member)}`}
                          aria-expanded={menu === member.studentId}
                          onClick={() =>
                            setMenu(
                              menu === member.studentId
                                ? null
                                : member.studentId,
                            )
                          }
                        >
                          <Ellipsis size={18} aria-hidden />
                        </button>
                      )}
                    </div>
                    {manage && menu === member.studentId && (
                      <div className="chat-actions">
                        <button
                          className="button button-outline chat-small-button"
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void action(async () => {
                              await withToken((token) =>
                                api.setMuted(
                                  roomId,
                                  member.studentId,
                                  !member.muted,
                                  token,
                                ),
                              );
                              setMenu(null);
                              setStatus(
                                member.muted
                                  ? 'Member unmuted.'
                                  : 'Member muted.',
                              );
                              await roster.reload();
                            })
                          }
                        >
                          {member.muted ? 'Unmute' : 'Mute'}
                        </button>
                        <button
                          className="button button-outline chat-small-button"
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setConfirmKick(member);
                            setMenu(null);
                          }}
                        >
                          Kick
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      {confirmKick && (
        <ConfirmAction
          title="Confirm kick member"
          action="Kick member"
          busy={busy}
          error={error}
          onCancel={() => setConfirmKick(null)}
          onConfirm={() =>
            void action(async () => {
              await withToken((token) =>
                api.kick(roomId, confirmKick.studentId, token),
              );
              setConfirmKick(null);
              setStatus('Member removed.');
              await roster.reload();
            })
          }
        >
          Remove {name(confirmKick)} from this room?
        </ConfirmAction>
      )}
    </aside>
  );
}
