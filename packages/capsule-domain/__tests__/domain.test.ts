import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildCapsuleRenderModel,
  normalizeStudioThemeKey,
  orderOpeningCapsule,
  safePublicSourceUrl,
  studioDocumentSchema,
} from '../src/index';

const ids = [
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000004',
];
const base = {
  capsuleId: '20000000-0000-4000-8000-000000000001',
  revisionId: '30000000-0000-4000-8000-000000000001',
  title: 'Poster',
  deck: 'The deck remains authored.',
  themeKey: 'poster' as const,
  coverPieceId: ids[0],
  blocks: [
    {
      id: 'hero',
      type: 'hero' as const,
      variant: 'type-over-image' as const,
      config: {},
      placements: [{ pieceId: ids[0], focalX: 0.5, focalY: 0.5, cropMode: 'cover' as const, altText: 'Red facade' }],
    },
    {
      id: 'triptych',
      type: 'sequence' as const,
      variant: 'triptych' as const,
      config: {},
      placements: ids.map((pieceId, index) => ({
        pieceId,
        focalX: 0.5,
        focalY: 0.5,
        cropMode: 'cover' as const,
        altText: `Image ${index + 1}`,
      })),
    },
  ],
};

test('rejects duplicate Piece placements', () => assert.equal(studioDocumentSchema.safeParse(base).success, false));

test('render model preserves overlay deck, triptych columns, and source-only credit', () => {
  const document = studioDocumentSchema.parse({
    ...base,
    blocks: [base.blocks[0], { ...base.blocks[1], placements: base.blocks[1].placements.slice(1) }],
  });
  const model = buildCapsuleRenderModel(document, [
    {
      id: ids[0],
      path: 'a.jpg',
      origin: 'curated',
      verification: 'self_labeled',
      sourceUrl: 'https://example.com/source',
    },
  ]);
  assert.equal(model.header.mode, 'hero-overlay');
  assert.equal(model.header.deck, 'The deck remains authored.');
  assert.equal(model.blocks[1].sequenceColumns, 3);
  assert.equal(model.colophon[0].sourceUrl, 'https://example.com/source');
});

test('safe source URLs are limited to http(s)', () => {
  assert.equal(safePublicSourceUrl('javascript:alert(1)'), null);
  assert.equal(safePublicSourceUrl(' https://veyra.example/source '), 'https://veyra.example/source');
});

test('opening Capsule leads without losing authored order', () => {
  const capsules = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(
    orderOpeningCapsule(capsules, 'b').map((capsule) => capsule.id),
    ['b', 'a', 'c'],
  );
});

test('unknown persisted World themes normalize to the safe default', () => {
  assert.equal(normalizeStudioThemeKey('journal'), 'journal');
  assert.equal(normalizeStudioThemeKey('unsupported'), 'monograph');
  assert.equal(normalizeStudioThemeKey(null), 'monograph');
});
