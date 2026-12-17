import { useSession } from '@campus-os/web-session';
import { useState, type SubmitEvent } from 'react';
import { Link } from 'react-router';
import { api, errorMessage, type Room, type SubgroupRequest } from './api';
import { Loading, LoadError } from './components/LoadState';
import { useLoad } from './use-load';

const labels = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
};

export function MySubgroupRequests({
  revision,
  joined,
}: {
  revision: number;
  joined: Room[];
}) {
  const requests = useLoad(api.mySubgroupRequests, revision);
  return (
    <section className="chat-subgroups" aria-label="My subgroup requests">
      <div className="chat-subgroup-heading">
        <h2>My subgroup requests</h2>
        <button
          type="button"
          className="button button-outline chat-small-button"
          onClick={() => void requests.reload()}
          disabled={requests.loading}
        >
          Refresh
        </button>
      </div>
      {requests.loading && <Loading label="Loading your subgroup requests" />}
      {requests.error && (
        <LoadError
          message={requests.error}
          retry={() => void requests.reload()}
        />
      )}
      {requests.data?.length === 0 && (
        <p className="chat-muted">You haven’t requested a subgroup yet.</p>
      )}
      <ul className="chat-room-list">
        {requests.data?.map((request) => (
          <li key={request._id} className="chat-request-row">
            <strong>{request.name}</strong>
            <p className="chat-muted">
              {request.courseId} · {labels[request.status]}
            </p>
            {request.rejectionReason && <p>{request.rejectionReason}</p>}
            {request.subgroupId &&
              joined.some(({ _id }) => _id === request.subgroupId) && (
                <Link to={`/rooms/${request.subgroupId}`}>Open subgroup</Link>
              )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AdminSubgroupRequests() {
  const { withToken } = useSession();
  const requests = useLoad(api.pendingSubgroupRequests);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  async function review(request: SubgroupRequest, reject = false) {
    setBusy(true);
    setStatus('');
    setError('');
    try {
      await withToken((token) =>
        reject
          ? api.rejectSubgroupRequest(request._id, reason.trim(), token)
          : api.approveSubgroupRequest(request._id, token),
      );
      requests.setData((current) =>
        current?.filter(({ _id }) => _id !== request._id),
      );
      setStatus(`${request.name} ${reject ? 'rejected' : 'approved'}.`);
      setRejecting(null);
      setReason('');
      await requests.reload();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function reject(
    event: SubmitEvent<HTMLFormElement>,
    request: SubgroupRequest,
  ) {
    event.preventDefault();
    if (!busy && reason.trim()) void review(request, true);
  }

  return (
    <>
      <h1>Subgroup Requests</h1>
      <section
        className="card chat-request-queue"
        aria-label="Pending subgroup requests"
      >
        <div className="chat-admin-heading">
          <h2>
            {requests.data ? `Pending · ${requests.data.length}` : 'Pending'}
          </h2>
          <button
            className="button button-outline chat-small-button"
            type="button"
            disabled={busy || requests.loading}
            onClick={() => void requests.reload()}
          >
            Refresh requests
          </button>
        </div>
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
        {requests.loading && <Loading label="Loading pending requests" />}
        {requests.error && (
          <LoadError
            message={requests.error}
            retry={() => void requests.reload()}
          />
        )}
        {requests.data?.length === 0 && (
          <p className="chat-muted">No pending subgroup requests.</p>
        )}
        <ul className="chat-room-list">
          {requests.data?.map((request) => (
            <li key={request._id} className="chat-request-row">
              <h3>{request.name}</h3>
              <p className="chat-muted">
                {request.courseId} · Requested by {request.studentId}
              </p>
              {request.description && <p>{request.description}</p>}
              {rejecting === request._id ? (
                <form onSubmit={(event) => reject(event, request)}>
                  <div className="field">
                    <label htmlFor="subgroup-rejection-reason">
                      Rejection reason
                    </label>
                    <textarea
                      id="subgroup-rejection-reason"
                      value={reason}
                      required
                      maxLength={500}
                      rows={3}
                      onChange={(event) => setReason(event.target.value)}
                      disabled={busy}
                    />
                  </div>
                  <div className="chat-actions">
                    <button
                      className="button chat-small-button"
                      disabled={busy || !reason.trim()}
                    >
                      Reject request
                    </button>
                    <button
                      className="button button-outline chat-small-button"
                      type="button"
                      disabled={busy}
                      onClick={() => setRejecting(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <div className="chat-actions">
                  <button
                    className="button chat-small-button"
                    type="button"
                    disabled={busy}
                    onClick={() => void review(request)}
                  >
                    Approve
                  </button>
                  <button
                    className="button button-outline chat-small-button"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setRejecting(request._id);
                      setReason('');
                    }}
                  >
                    Reject
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
