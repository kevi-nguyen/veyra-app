import Link from 'next/link';
import {
  buildCapsuleRenderModel,
  STRUCTURAL_THEMES,
  type CapsuleRenderModel,
  type RenderBlock,
  type RenderPlacement,
} from '@veyra/capsule-domain';

import { capsulePath, profilePath } from '../lib/site';
import type { PublicCapsuleV2, PublicPiece, PublicWorldV2 } from './public-world';
import styles from './world.module.css';

const THEMES = STRUCTURAL_THEMES;

function Frame({
  placement,
  piece,
  url,
  className = '',
  aspect,
}: {
  placement: RenderPlacement;
  piece?: PublicPiece;
  url?: string;
  className?: string;
  aspect?: number;
}) {
  return (
    <figure className={`${styles.frame} ${className}`} style={aspect ? { aspectRatio: aspect } : undefined}>
      {url ? (
        <img
          src={url}
          alt={placement.altText}
          style={{
            objectFit: placement.cropMode,
            objectPosition: `${placement.focalX * 100}% ${placement.focalY * 100}%`,
          }}
        />
      ) : (
        <div className={styles.missing}>{piece?.altText || 'Image'}</div>
      )}
      {placement.caption ? <figcaption>{placement.caption}</figcaption> : null}
    </figure>
  );
}

function BlockView({
  block,
  header,
  pieceMap,
  urls,
  theme,
}: {
  block: RenderBlock;
  header: CapsuleRenderModel['header'];
  pieceMap: Map<string, PublicPiece>;
  urls: Map<string, string>;
  theme: (typeof THEMES)[keyof typeof THEMES];
}) {
  if (block.type === 'text')
    return <div className={block.variant === 'lede' ? styles.lede : styles.note}>{block.config.body}</div>;
  if (block.type === 'palette')
    return (
      <div
        className={`${styles.palette} ${block.variant === 'band' ? styles.paletteBand : ''}`}
        aria-label={`Palette: ${(block.config.colors ?? []).join(', ')}`}>
        {(block.config.colors ?? []).map((color) => (
          <span key={color} style={{ background: color }} />
        ))}
      </div>
    );
  if (block.type === 'sequence')
    return (
      <div className={`${styles.sequence} ${styles[block.variant] ?? ''}`}>
        {block.placements.map((placement) => {
          const piece = pieceMap.get(placement.pieceId);
          return (
            <Frame
              key={placement.pieceId}
              placement={placement}
              piece={piece}
              url={piece ? urls.get(piece.path) : undefined}
              aspect={1}
            />
          );
        })}
      </div>
    );
  const placement = block.placements[0];
  if (!placement) return null;
  const piece = pieceMap.get(placement.pieceId);
  const overlay = block.variant === 'type-over-image';
  return (
    <div className={overlay || block.variant === 'bleed' ? styles.bleed : styles.inset}>
      <Frame
        placement={placement}
        piece={piece}
        url={piece ? urls.get(piece.path) : undefined}
        className={block.type === 'hero' ? styles.hero : styles.spread}
        aspect={block.type === 'hero' ? theme.heroAspect : theme.spreadAspect}
      />
      {overlay ? (
        <div className={styles.overlay}>
          <span>{header.eyebrow}</span>
          <h2>{header.title}</h2>
          {header.deck ? <p>{header.deck}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

export function CapsuleRendererV2({
  capsule,
  urls,
}: {
  capsule: PublicCapsuleV2;
  urls: Map<string, string>;
  standalone?: boolean;
}) {
  const theme = THEMES[capsule.themeKey];
  const pieceMap = new Map(capsule.pieces.map((piece) => [piece.id, piece]));
  const model = buildCapsuleRenderModel(
    {
      capsuleId: capsule.id,
      revisionId: capsule.revisionId,
      title: capsule.title,
      deck: capsule.deck ?? '',
      themeKey: capsule.themeKey,
      coverPieceId: capsule.coverPieceId,
      blocks: capsule.blocks,
    },
    capsule.pieces,
  );
  return (
    <article className={styles.capsule} style={{ background: theme.background, color: theme.text }}>
      {model.header.mode === 'normal' ? (
        <header className={styles.capsuleHeader}>
          <span style={{ color: theme.accent }}>CAPSULE</span>
          <h2>{model.header.title}</h2>
          {model.header.deck ? <p style={{ color: theme.muted }}>{model.header.deck}</p> : null}
        </header>
      ) : null}
      <div style={{ display: 'flex', flexDirection: 'column', gap: theme.gap }}>
        {model.blocks.map((block) => (
          <BlockView key={block.id} block={block} header={model.header} pieceMap={pieceMap} urls={urls} theme={theme} />
        ))}
      </div>
      <Colophon model={model} />
    </article>
  );
}

function Colophon({ model }: { model: CapsuleRenderModel }) {
  return (
    <section className={styles.colophon}>
      <h3>Sources</h3>
      {model.colophon.map((entry) => (
        <div key={entry.pieceId}>
          <span>{entry.label}</span>
          <span>
            {entry.origin.replace('_', ' ')} · {entry.verification.replace('_', ' ')}
            {entry.sourceCreator
              ? ` · ${entry.sourceCreator}`
              : entry.sourcePlatform
                ? ` · ${entry.sourcePlatform}`
                : ''}
            {entry.sourceUrl ? (
              <>
                {' '}
                ·{' '}
                <a href={entry.sourceUrl} target="_blank" rel="noreferrer">
                  Source ↗
                </a>
              </>
            ) : null}
          </span>
        </div>
      ))}
    </section>
  );
}

export function WorldRendererV2({ world, urls }: { world: PublicWorldV2; urls: Map<string, string> }) {
  const theme = THEMES[world.themeKey] ?? THEMES.monograph;
  const background = world.backgroundColor ?? theme.background;
  const text = world.textColor ?? theme.text;
  const accent = world.accentColor ?? theme.accent;
  const display = world.displayTypeKey === 'modern' ? 'system-ui' : 'Georgia, serif';
  const body = world.bodyTypeKey === 'serif' ? 'Georgia, serif' : 'system-ui';
  const coverUrl = world.coverPiece ? urls.get(world.coverPiece.path) : undefined;
  return (
    <main className={styles.world} style={{ background, color: text, fontFamily: body }}>
      <section
        className={`${styles.cover} ${coverUrl ? styles.coverImage : ''}`}
        style={{
          backgroundColor: theme.text,
          backgroundImage: coverUrl ? `url(${JSON.stringify(coverUrl)})` : undefined,
        }}>
        <div className={styles.coverContent} style={{ fontFamily: body }}>
          <span>@{world.username}</span>
          <h1 style={{ fontFamily: display }}>{world.worldTitle}</h1>
          {world.manifesto ? <p>{world.manifesto}</p> : null}
          <b>↓</b>
        </div>
      </section>
      {world.capsules.map((capsule) => (
        <section
          key={capsule.id}
          className={
            capsule.presentationVariant === 'divider'
              ? styles.chapterDivider
              : capsule.presentationVariant === 'immersive'
                ? styles.chapterImmersive
                : undefined
          }
          style={capsule.presentationVariant === 'divider' ? { borderColor: accent } : undefined}>
          <CapsuleRendererV2 capsule={capsule} urls={urls} />
          <Link
            className={styles.open}
            style={{ borderColor: accent }}
            href={capsulePath(world.username, capsule.slug)}>
            Open this Capsule <span>↗</span>
          </Link>
        </section>
      ))}
      <footer className={styles.index}>
        <h2 style={{ fontFamily: display }}>World index</h2>
        <p>
          {world.displayName || `@${world.username}`} · {world.capsules.length}{' '}
          {world.capsules.length === 1 ? 'Capsule' : 'Capsules'}
        </p>
        <Link href={profilePath(world.username)}>@{world.username}</Link>
      </footer>
    </main>
  );
}
