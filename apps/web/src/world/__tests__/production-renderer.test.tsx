import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { CapsuleRendererV2, WorldRendererV2 } from '../WorldRenderer';
import type { PublicCapsuleV2, PublicWorldV2 } from '../public-world';

const ids = [
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000004',
];
const pieces = ids.map((id, index) => ({
  id,
  path: `${index}.jpg`,
  altText: `Image ${index + 1}`,
  origin: index === 0 ? 'curated' : 'original',
  verification: 'self_labeled',
  sourceUrl: index === 0 ? 'https://example.com/source-only' : null,
  sourceCreator: null,
  sourcePlatform: null,
}));
const placement = (pieceId: string, index: number) => ({
  pieceId,
  focalX: 0.5,
  focalY: 0.5,
  cropMode: 'cover' as const,
  altText: `Image ${index + 1}`,
});
const capsule: PublicCapsuleV2 = {
  id: '20000000-0000-4000-8000-000000000001',
  revisionId: '30000000-0000-4000-8000-000000000001',
  slug: 'poster-regression',
  title: 'Poster title',
  deck: 'Poster deck remains visible.',
  themeKey: 'poster',
  coverPieceId: ids[0],
  publishedAt: '2026-07-13T00:00:00Z',
  pieces,
  presentationVariant: 'standard',
  blocks: [
    { id: 'hero', type: 'hero', variant: 'type-over-image', config: {}, placements: [placement(ids[0], 0)] },
    { id: 'three', type: 'sequence', variant: 'triptych', config: {}, placements: ids.slice(1).map(placement) },
  ],
};

describe('production web renderer regressions', () => {
  it('renders the Poster overlay deck and a source-only public link', () => {
    const markup = renderToStaticMarkup(
      <CapsuleRendererV2 capsule={capsule} urls={new Map(pieces.map((piece) => [piece.path, `/${piece.path}`]))} />,
    );
    expect(markup).toContain('Poster title');
    expect(markup).toContain('Poster deck remains visible.');
    expect(markup).toContain('href="https://example.com/source-only"');
    expect(markup).toContain('alt="Image 1"');
  });

  it('keeps the selected body family on the World manifesto', () => {
    const world: PublicWorldV2 = {
      id: '40000000-0000-4000-8000-000000000001',
      username: 'creator',
      displayName: 'Creator',
      avatarPath: null,
      worldTitle: 'World',
      manifesto: 'Serif manifesto',
      themeKey: 'poster',
      backgroundColor: null,
      textColor: null,
      accentColor: null,
      displayTypeKey: 'editorial',
      bodyTypeKey: 'serif',
      transitionStyle: 'fade',
      openingCapsuleId: capsule.id,
      coverPiece: null,
      capsules: [capsule],
    };
    const markup = renderToStaticMarkup(<WorldRendererV2 world={world} urls={new Map()} />);
    expect(markup).toContain('font-family:Georgia, serif');
    expect(markup).toContain('Serif manifesto');
  });

  it('falls back safely when persisted World theme data is outside the grammar', () => {
    const world: PublicWorldV2 = {
      id: '40000000-0000-4000-8000-000000000001',
      username: 'creator',
      displayName: 'Creator',
      avatarPath: null,
      worldTitle: 'World',
      manifesto: null,
      themeKey: 'unsupported' as unknown as PublicWorldV2['themeKey'],
      backgroundColor: null,
      textColor: null,
      accentColor: null,
      displayTypeKey: 'editorial',
      bodyTypeKey: 'system',
      transitionStyle: 'fade',
      openingCapsuleId: null,
      coverPiece: null,
      capsules: [],
    };
    const markup = renderToStaticMarkup(<WorldRendererV2 world={world} urls={new Map()} />);
    expect(markup).toContain('World');
    expect(markup).toContain('background:#F6F2EB');
  });

  it('does not collapse authored triptychs in the narrow-width rule', () => {
    const css = readFileSync(fileURLToPath(new URL('../world.module.css', import.meta.url)), 'utf8');
    const narrowRule = css.match(/@media \(max-width: 600px\)[\s\S]*$/)?.[0] ?? '';
    expect(narrowRule).not.toMatch(/\.triptych\s*\{[^}]*grid-template-columns:\s*1fr/);
    expect(css).toMatch(/\.triptych\s*\{\s*grid-template-columns:\s*repeat\(3, 1fr\)/);
  });
});
