import Link from 'next/link';

export default function Home() {
  return (
    <main className="landing">
      <nav className="site-nav shell">
        <Link href="/" className="wordmark">
          Veyra
        </Link>
        <a href="veyra://" className="nav-link">
          Open app
        </a>
      </nav>
      <section className="hero shell">
        <p className="eyebrow">A CREATIVE MEDIUM FOR TASTE</p>
        <h1>Your visual world, composed with intention.</h1>
        <p className="hero-copy">Gather Pieces, author Capsules, and publish a World that feels recognizably yours.</p>
        <div className="cta-row">
          <a className="button button-primary" href="veyra://">
            Open Veyra
          </a>
        </div>
      </section>
      <section className="manifesto shell">
        <article>
          <span>01</span>
          <h2>Compose</h2>
          <p>Turn images, colors, places, and references into small editorial capsules.</p>
        </article>
        <article>
          <span>02</span>
          <h2>Publish</h2>
          <p>Make a stable expression public only when the composition feels ready.</p>
        </article>
        <article>
          <span>03</span>
          <h2>Express</h2>
          <p>Let visitors experience your whole World—not a grid or popularity contest.</p>
        </article>
      </section>
    </main>
  );
}
