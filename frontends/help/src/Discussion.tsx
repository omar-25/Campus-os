import { type User, useSession } from '@campus-os/web-session';
import { ArrowLeft, Trash2 } from 'lucide-react';
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type SubmitEvent,
} from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { api, ApiError, BODY_LIMIT, errorMessage } from './api';
import { Byline, CategoryChip, LoadError, Loading } from './components';
import { useLoad } from './use-load';

type Deletion = { kind: 'post' | 'reply'; id: string };

export function Discussion({ postId, user }: { postId: string; user: User }) {
  const { withToken } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const backLink = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => {
    backLink.current?.scrollIntoView?.({ block: 'start' });
    backLink.current?.focus({ preventScroll: true });
  }, []);
  const returnPath =
    typeof location.state?.from === 'string' &&
    /^\/(?:my-posts)?(?:\?[^#]*)?$/.test(location.state.from)
      ? location.state.from
      : '/';
  const backLabel = returnPath.startsWith('/my-posts')
    ? 'Back to My Posts'
    : 'Back to Browse Posts';
  const load = useCallback(
    async (token: string) => {
      const [post, replies] = await Promise.all([
        api.post(token, postId),
        api.replies(token, postId),
      ]);
      return { post, replies };
    },
    [postId],
  );
  const discussion = useLoad(load);
  const [body, setBody] = useState('');
  const [replying, setReplying] = useState(false);
  const [replyError, setReplyError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [deletion, setDeletion] = useState<Deletion | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const student = user.roles.includes('student');
  const admin = user.roles.includes('admin');
  const canDelete = (authorId: string) =>
    admin || (student && authorId === user.id);

  async function submitReply(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (replying) return;
    const text = body.trim();
    setFeedback('');
    if (!text || text.length > BODY_LIMIT) {
      setReplyError('Enter a reply within the field limit.');
      return;
    }
    setReplying(true);
    setReplyError('');
    try {
      await withToken((token) => api.reply(token, postId, text));
      setBody('');
      setFeedback('Reply posted.');
      await discussion.reload();
    } catch (error) {
      setReplyError(errorMessage(error));
    } finally {
      setReplying(false);
    }
  }

  async function remove() {
    if (!deletion || deleting) return;
    setDeleting(true);
    setDeleteError('');
    setFeedback('');
    try {
      if (deletion.kind === 'post') {
        await withToken((token) => api.deletePost(token, deletion.id));
        void navigate(returnPath, {
          replace: true,
          state: { feedback: 'Post deleted.' },
        });
      } else {
        await withToken((token) => api.deleteReply(token, deletion.id));
        setDeletion(null);
        setFeedback('Reply deleted.');
        await discussion.reload();
      }
    } catch (error) {
      setDeleteError(errorMessage(error));
    } finally {
      setDeleting(false);
    }
  }

  function confirm(kind: Deletion['kind'], id: string) {
    setDeleteError('');
    setDeletion({ kind, id });
  }

  return (
    <div className="help-page help-discussion">
      <Link ref={backLink} className="help-back" to={returnPath}>
        <ArrowLeft size={17} aria-hidden /> {backLabel}
      </Link>
      {discussion.loading && <Loading label="Loading discussion" />}
      {discussion.error instanceof ApiError &&
      discussion.error.status === 404 ? (
        <section className="card help-empty">
          <h1>Post unavailable</h1>
          <p>This post may have been removed.</p>
        </section>
      ) : (
        discussion.error != null && (
          <LoadError
            error={discussion.error}
            retry={() => void discussion.reload()}
          />
        )
      )}
      {feedback && (
        <p className="notice help-success" role="status">
          {feedback}
        </p>
      )}
      {discussion.data && (
        <>
          <article className="card help-thread">
            <div className="help-thread-top">
              <CategoryChip category={discussion.data.post.category} />
              {canDelete(discussion.data.post.authorId) && (
                <DeleteButton
                  kind="post"
                  onClick={() => confirm('post', postId)}
                />
              )}
            </div>
            <h1>{discussion.data.post.title}</h1>
            <Byline
              authorId={discussion.data.post.authorId}
              createdAt={discussion.data.post.createdAt}
              user={user}
            />
            <p className="help-full-text">{discussion.data.post.body}</p>
          </article>
          <section className="help-replies" aria-labelledby="replies-heading">
            <h2 id="replies-heading">
              Replies ({discussion.data.replies.length})
            </h2>
            {discussion.data.replies.length === 0 && (
              <p className="help-meta">No replies yet.</p>
            )}
            {discussion.data.replies.map((reply) => (
              <article key={reply._id} className="card help-reply">
                <div className="help-thread-top">
                  <Byline
                    authorId={reply.authorId}
                    createdAt={reply.createdAt}
                    user={user}
                  />
                  {canDelete(reply.authorId) && (
                    <DeleteButton
                      kind="reply"
                      onClick={() => confirm('reply', reply._id)}
                    />
                  )}
                </div>
                <p className="help-full-text">{reply.body}</p>
              </article>
            ))}
          </section>
          {student && (
            <form
              className="card help-composer"
              aria-label="Post a reply"
              onSubmit={(event) => void submitReply(event)}
            >
              <div className="field">
                <label htmlFor="reply">Your reply</label>
                <textarea
                  id="reply"
                  rows={3}
                  required
                  maxLength={BODY_LIMIT}
                  value={body}
                  disabled={replying}
                  onChange={(event) => setBody(event.target.value)}
                />
              </div>
              {replyError && (
                <p className="notice notice-error" role="alert">
                  {replyError}
                </p>
              )}
              <button type="submit" className="button" disabled={replying}>
                {replying ? 'Posting…' : 'Post reply'}
              </button>
            </form>
          )}
        </>
      )}
      {deletion && (
        <ConfirmDelete
          kind={deletion.kind}
          busy={deleting}
          error={deleteError}
          onCancel={() => setDeletion(null)}
          onConfirm={() => void remove()}
        />
      )}
    </div>
  );
}

function DeleteButton({
  kind,
  onClick,
}: {
  kind: Deletion['kind'];
  onClick: () => void;
}) {
  return (
    <button
      className="icon-button help-delete"
      type="button"
      aria-label={`Delete ${kind}`}
      title={`Delete ${kind}`}
      onClick={onClick}
    >
      <Trash2 size={17} aria-hidden />
    </button>
  );
}

function ConfirmDelete({
  kind,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  kind: Deletion['kind'];
  busy: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
      return () => dialog.close();
    }
    dialog.open = true;
  }, []);
  return (
    <dialog
      ref={ref}
      className="card help-dialog"
      aria-labelledby="delete-heading"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <h2 id="delete-heading">Delete {kind}?</h2>
      <p>
        {kind === 'post'
          ? 'This removes the post and its replies.'
          : 'This permanently removes the reply.'}
      </p>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      <div className="help-dialog-actions">
        <button
          type="button"
          className="button button-outline"
          onClick={onCancel}
          autoFocus
          disabled={busy}
        >
          Cancel
        </button>
        <button
          type="button"
          className="button help-danger"
          onClick={onConfirm}
          disabled={busy}
        >
          {busy ? 'Deleting…' : 'Delete'}
        </button>
      </div>
    </dialog>
  );
}
