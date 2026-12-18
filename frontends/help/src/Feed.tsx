import { type User, useSession } from '@campus-os/web-session';
import { ArrowRight, CircleHelp, Plus, Search } from 'lucide-react';
import {
  useCallback,
  useRef,
  useState,
  type Ref,
  type SubmitEvent,
} from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import {
  api,
  BODY_LIMIT,
  categories,
  errorMessage,
  SEARCH_LIMIT,
  TITLE_LIMIT,
  type Category,
  type PostFields,
} from './api';
import { Byline, CategoryChip, LoadError, Loading } from './components';
import { useLoad } from './use-load';

const filters = [
  ['all', 'All Posts'],
  ['QUESTIONS', 'Questions'],
  ['LOST_AND_FOUND', 'Lost & Found'],
] as const;

export function Feed({ user, own }: { user: User; own: boolean }) {
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const active =
    filters.find(([value]) => value === params.get('category'))?.[0] ?? 'all';
  const q = (params.get('q') ?? '').trim();
  const load = useCallback((token: string) => api.posts(token, q), [q]);
  const posts = useLoad(load);
  const composer = useRef<HTMLElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const canPost = user.roles.includes('student');
  const filtered = posts.data?.filter(
    (post) =>
      (!own || post.authorId === user.id) &&
      (active === 'all' || post.category === active),
  );

  function update(key: 'category' | 'q', value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  }

  function refreshAfterPost() {
    if (q || active !== 'all') setParams({});
    if (!q) void posts.reload();
  }

  return (
    <div className="help-page">
      <header className="help-page-head">
        <h1>{own ? 'My Posts' : 'Help Hub'}</h1>
        {canPost && (
          <button
            className="button help-ask-button"
            type="button"
            onClick={() => {
              composer.current?.scrollIntoView({ block: 'start' });
              titleInput.current?.focus({ preventScroll: true });
            }}
          >
            <Plus size={17} aria-hidden /> Ask campus
          </button>
        )}
      </header>
      {location.state?.feedback === 'Post deleted.' && (
        <p className="notice help-success" role="status">
          Post deleted.
        </p>
      )}
      <div className="help-toolbar">
        <div className="help-filters" role="group" aria-label="Post categories">
          {filters.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="help-filter"
              aria-pressed={active === value}
              onClick={() => update('category', value === 'all' ? '' : value)}
            >
              {label}
            </button>
          ))}
        </div>
        <PostSearch key={q} query={q} onSearch={(next) => update('q', next)} />
      </div>
      <div className={`help-feed-layout${canPost ? ' with-composer' : ''}`}>
        <section
          className="help-post-list"
          aria-label={own ? 'My posts' : 'Campus posts'}
        >
          {posts.loading && <Loading label="Loading posts" />}
          {posts.error != null && (
            <LoadError error={posts.error} retry={() => void posts.reload()} />
          )}
          {filtered?.length === 0 && (
            <div className="card help-empty">
              <CircleHelp size={24} aria-hidden />
              <h2>
                {q || active !== 'all'
                  ? 'No matching posts'
                  : own
                    ? 'No posts yet'
                    : 'No campus posts yet'}
              </h2>
              {q || active !== 'all' ? (
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => setParams({})}
                >
                  Clear filters
                </button>
              ) : (
                own && <Link to="/">Browse Posts</Link>
              )}
            </div>
          )}
          {filtered?.map((post) => {
            const discussionLink = {
              to: `/posts/${encodeURIComponent(post._id)}`,
              state: { from: location.pathname + location.search },
            };
            return (
              <article className="card help-post" key={post._id}>
                <CategoryChip category={post.category} />
                <h2>
                  <Link {...discussionLink}>{post.title}</Link>
                </h2>
                <p className="help-preview">{post.body}</p>
                <div className="help-post-footer">
                  <Byline
                    authorId={post.authorId}
                    createdAt={post.createdAt}
                    user={user}
                  />
                  <Link
                    {...discussionLink}
                    className="help-view-discussion"
                    aria-label={`View discussion: ${post.title}`}
                  >
                    View discussion <ArrowRight size={15} aria-hidden />
                  </Link>
                </div>
              </article>
            );
          })}
        </section>
        {canPost && (
          <PostComposer
            sectionRef={composer}
            titleInput={titleInput}
            onCreated={refreshAfterPost}
          />
        )}
      </div>
    </div>
  );
}

function PostSearch({
  query,
  onSearch,
}: {
  query: string;
  onSearch: (query: string) => void;
}) {
  const [draft, setDraft] = useState(query);
  return (
    <form
      role="search"
      className="help-search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(draft.trim());
      }}
    >
      <div className="field">
        <input
          type="search"
          aria-label="Search posts"
          placeholder="Search posts"
          maxLength={SEARCH_LIMIT}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
      </div>
      <button className="button button-outline" type="submit">
        <Search size={16} aria-hidden /> Search
      </button>
      {query && (
        <button
          className="button button-outline"
          type="button"
          onClick={() => onSearch('')}
        >
          Clear search
        </button>
      )}
    </form>
  );
}

function PostComposer({
  sectionRef,
  titleInput,
  onCreated,
}: {
  sectionRef: Ref<HTMLElement>;
  titleInput: Ref<HTMLInputElement>;
  onCreated: () => void;
}) {
  const { withToken } = useSession();
  const [fields, setFields] = useState<PostFields>({
    title: '',
    body: '',
    category: 'QUESTIONS',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [posted, setPosted] = useState<string | null>(null);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const title = fields.title.trim();
    const body = fields.body.trim();
    setPosted(null);
    if (
      !title ||
      !body ||
      title.length > TITLE_LIMIT ||
      body.length > BODY_LIMIT
    ) {
      setError('Enter a title and details within the field limits.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const post = await withToken((token) =>
        api.createPost(token, { title, body, category: fields.category }),
      );
      setFields({ title: '', body: '', category: 'QUESTIONS' });
      setPosted(post._id);
      onCreated();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      ref={sectionRef}
      className="card help-composer"
      aria-labelledby="ask-heading"
    >
      <h2 id="ask-heading">Ask the campus</h2>
      {posted && (
        <p role="status" className="notice help-success">
          Your post is live.{' '}
          <Link to={`/posts/${encodeURIComponent(posted)}`}>View post</Link>
        </p>
      )}
      {error && (
        <p role="alert" className="notice notice-error">
          {error}
        </p>
      )}
      <form aria-label="Ask campus" onSubmit={(event) => void submit(event)}>
        <fieldset disabled={busy} className="help-fields">
          <div className="field">
            <label htmlFor="help-category">Type</label>
            <select
              id="help-category"
              value={fields.category}
              onChange={(event) =>
                setFields({
                  ...fields,
                  category: event.target.value as Category,
                })
              }
            >
              {Object.entries(categories).map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="help-title">Title</label>
            <input
              id="help-title"
              ref={titleInput}
              placeholder="Short summary"
              maxLength={TITLE_LIMIT}
              required
              value={fields.title}
              onChange={(event) =>
                setFields({ ...fields, title: event.target.value })
              }
            />
          </div>
          <div className="field">
            <label htmlFor="help-details">Details</label>
            <textarea
              id="help-details"
              rows={4}
              placeholder="What do you need?"
              maxLength={BODY_LIMIT}
              required
              value={fields.body}
              onChange={(event) =>
                setFields({ ...fields, body: event.target.value })
              }
            />
          </div>
          <button className="button button-wide" type="submit">
            {busy ? 'Posting…' : 'Post'}
          </button>
        </fieldset>
      </form>
    </section>
  );
}
