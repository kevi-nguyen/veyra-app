import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="unavailable">
      <div>
        <p className="eyebrow">VEYRA</p>
        <h1>This page isn’t available.</h1>
        <p>It may be private, removed, or the link may be wrong.</p>
        <Link href="/" className="button button-primary">
          Visit Veyra
        </Link>
      </div>
    </main>
  );
}
