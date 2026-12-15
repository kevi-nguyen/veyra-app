import Link from 'next/link';

export function PublicNav({ backHref }: { backHref?: string }) {
  return (
    <nav className="site-nav public-nav shell">
      <Link href="/" className="wordmark">
        Veyra
      </Link>
      {backHref ? (
        <Link href={backHref} className="back-link">
          Back to profile
        </Link>
      ) : (
        <a href="veyra://" className="nav-link">
          Open app
        </a>
      )}
    </nav>
  );
}

export function BottomCta() {
  return (
    <section className="bottom-cta">
      <h2>Build your own world on Veyra.</h2>
      <p>Collect what moves you and compose a profile for your taste.</p>
      <a href="veyra://" className="button">
        Open Veyra
      </a>
    </section>
  );
}

export function Tags({ tags }: { tags: Array<{ id: string; name: string }> }) {
  if (tags.length === 0) return null;
  return (
    <div className="tag-list">
      {tags.map((tag) => (
        <span className="tag" key={tag.id}>
          {tag.name}
        </span>
      ))}
    </div>
  );
}

export function Creator({
  username,
  name,
  avatarUrl,
  href,
}: {
  username: string;
  name: string | null;
  avatarUrl?: string;
  href: string;
}) {
  return (
    <Link href={href} className="creator-line">
      <span className="creator-avatar">{avatarUrl ? <img src={avatarUrl} alt="" /> : null}</span>
      <span>{name || `@${username}`}</span>
    </Link>
  );
}
