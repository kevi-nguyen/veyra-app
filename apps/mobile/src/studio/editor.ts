import type { Piece } from '@/lib/queries/pieces';

import {
  MAX_PIECES_PER_CAPSULE,
  type CropMode,
  type StudioBlock,
  type StudioDocument,
  type StudioThemeKey,
  studioBlockSchema,
} from './document';

export type EditorAction =
  | { type: 'hydrate'; value: StudioDocument }
  | { type: 'set_title'; value: string }
  | { type: 'set_deck'; value: string }
  | { type: 'set_theme'; value: StudioThemeKey }
  | { type: 'toggle_piece'; piece: Piece }
  | { type: 'move_piece'; pieceId: string; direction: -1 | 1 }
  | { type: 'set_hero'; pieceId: string }
  | { type: 'set_focal'; pieceId: string; x: number; y: number }
  | { type: 'set_crop_mode'; pieceId: string; value: CropMode }
  | { type: 'set_alt_text'; pieceId: string; value: string }
  | { type: 'set_caption'; pieceId: string; value: string }
  | { type: 'set_block_variant'; blockId: string; value: string }
  | { type: 'toggle_piece_group'; pieceId: string }
  | { type: 'set_note'; value: string }
  | { type: 'set_palette'; colors: string[] | null };

export function placedPieceIds(doc: StudioDocument): string[] {
  return doc.blocks.flatMap((block) => block.placements.map((placement) => placement.pieceId));
}

function placement(piece: Piece) {
  return {
    pieceId: piece.id,
    focalX: 0.5,
    focalY: 0.5,
    cropMode: 'cover' as const,
    altText: piece.defaultAltText?.trim() ?? '',
  };
}

function mediaBlocks(doc: StudioDocument) {
  return doc.blocks.filter((block) => !['text', 'palette'].includes(block.type));
}

function noteBlock(doc: StudioDocument) {
  return doc.blocks.find((block) => block.type === 'text');
}

function paletteBlock(doc: StudioDocument) {
  return doc.blocks.find((block) => block.type === 'palette');
}

function withPlacements(block: StudioBlock, placements: StudioBlock['placements']): StudioBlock {
  switch (block.type) {
    case 'hero':
      return { ...block, placements };
    case 'spread':
      return { ...block, placements };
    case 'sequence':
      return { ...block, placements };
    case 'text':
      return { ...block, placements };
    case 'palette':
      return { ...block, placements };
  }
}

/** Reflows the same ordered placements into a structurally different theme. */
export function reflow(doc: StudioDocument, themeKey: StudioThemeKey): StudioDocument {
  const all = mediaBlocks(doc).flatMap((block) => block.placements);
  const heroId = doc.coverPieceId ?? all[0]?.pieceId ?? null;
  const ordered = heroId ? [all.find((p) => p.pieceId === heroId), ...all.filter((p) => p.pieceId !== heroId)] : all;
  const clean = ordered.filter((value): value is NonNullable<typeof value> => value != null);
  const blocks: StudioBlock[] = [];
  const id = (suffix: string) => `${doc.revisionId}-${suffix}`;

  if (clean[0]) {
    blocks.push({
      id: id('hero'),
      type: 'hero',
      variant: themeKey === 'poster' ? 'type-over-image' : themeKey === 'journal' ? 'inset' : 'quiet',
      config: {},
      placements: [clean[0]],
    });
  }
  const rest = clean.slice(1);
  if (themeKey === 'journal') {
    for (let index = 0; index < rest.length; index += 3) {
      const group = rest.slice(index, index + 3);
      blocks.push({
        id: id(`sequence-${index}`),
        type: 'sequence',
        variant: group.length === 3 ? 'triptych' : group.length === 2 ? 'pair' : 'stack',
        config: {},
        placements: group,
      });
    }
  } else if (themeKey === 'poster') {
    for (let index = 0; index < rest.length; index += 2) {
      const group = rest.slice(index, index + 2);
      blocks.push({
        id: id(`poster-${index}`),
        type: 'sequence',
        variant: group.length === 2 ? 'pair' : 'stack',
        config: {},
        placements: group,
      });
    }
  } else {
    rest.forEach((item, index) =>
      blocks.push({
        id: id(`spread-${index}`),
        type: 'spread',
        variant: 'full',
        config: {},
        placements: [item],
      }),
    );
  }
  const note = noteBlock(doc);
  if (note?.config.body)
    blocks.splice(Math.min(2, blocks.length), 0, { ...note, variant: themeKey === 'monograph' ? 'lede' : 'note' });
  const palette = paletteBlock(doc);
  if (palette) blocks.push(palette);
  return { ...doc, themeKey, coverPieceId: heroId, blocks };
}

function reorder(doc: StudioDocument, pieceId: string, direction: -1 | 1): StudioDocument {
  const blocks = mediaBlocks(doc);
  const pieces = blocks.flatMap((block) => block.placements);
  const from = pieces.findIndex((item) => item.pieceId === pieceId);
  const to = from + direction;
  // The hero is structural, so reordering only changes the sequence after it.
  if (from < 1 || to < 1 || to >= pieces.length) return doc;
  const next = [...pieces];
  [next[from], next[to]] = [next[to], next[from]];
  let cursor = 0;
  return {
    ...doc,
    blocks: doc.blocks.map((block) => {
      if (['text', 'palette'].includes(block.type)) return block;
      const placements = next.slice(cursor, cursor + block.placements.length);
      cursor += block.placements.length;
      return withPlacements(block, placements);
    }),
  };
}

function promoteHero(doc: StudioDocument, pieceId: string): StudioDocument {
  if (doc.coverPieceId === pieceId) return doc;
  const heroBlock = doc.blocks.find((block) => block.type === 'hero');
  const nextBlock = doc.blocks.find((block) => block.placements.some((item) => item.pieceId === pieceId));
  const currentHero = heroBlock?.placements[0];
  const nextHero = nextBlock?.placements.find((item) => item.pieceId === pieceId);
  if (!heroBlock || !nextBlock || !currentHero || !nextHero) return doc;
  return {
    ...doc,
    coverPieceId: pieceId,
    blocks: doc.blocks.map((block) =>
      withPlacements(
        block,
        block.placements.map((item) =>
          item.pieceId === pieceId ? currentHero : item.pieceId === currentHero.pieceId ? nextHero : item,
        ),
      ),
    ),
  };
}

function togglePieceGroup(doc: StudioDocument, pieceId: string): StudioDocument {
  const sourceIndex = doc.blocks.findIndex((block) => block.placements.some((item) => item.pieceId === pieceId));
  const source = doc.blocks[sourceIndex];
  if (!source || source.type === 'hero' || doc.coverPieceId === pieceId) return doc;
  const item = source.placements.find((placement) => placement.pieceId === pieceId);
  if (!item) return doc;
  const blocks = [...doc.blocks];
  if (source.type === 'sequence' && source.placements.length > 1) {
    const remaining = source.placements.filter((placement) => placement.pieceId !== pieceId);
    blocks[sourceIndex] = {
      ...source,
      variant: remaining.length === 1 ? 'stack' : remaining.length === 2 ? 'pair' : 'triptych',
      placements: remaining,
    };
    blocks.splice(sourceIndex + 1, 0, {
      id: `${doc.revisionId}-isolated-${pieceId}`,
      type: 'spread',
      variant: doc.themeKey === 'poster' ? 'bleed' : 'full',
      config: {},
      placements: [item],
    });
    return { ...doc, blocks };
  }
  const adjacentIndex = blocks.findIndex(
    (block, index) =>
      index !== sourceIndex &&
      block.type !== 'hero' &&
      (block.type === 'sequence' || block.type === 'spread') &&
      block.placements.length < 3,
  );
  if (adjacentIndex < 0) return doc;
  const target = blocks[adjacentIndex];
  if (target.type !== 'spread' && target.type !== 'sequence') return doc;
  const placements = sourceIndex < adjacentIndex ? [item, ...target.placements] : [...target.placements, item];
  blocks[adjacentIndex] = {
    ...target,
    type: 'sequence',
    variant: placements.length === 2 ? 'pair' : 'triptych',
    placements,
  };
  blocks.splice(sourceIndex, 1);
  return { ...doc, blocks };
}

export function editorReducer(doc: StudioDocument, action: EditorAction): StudioDocument {
  switch (action.type) {
    case 'hydrate':
      return action.value;
    case 'set_title':
      return { ...doc, title: action.value.slice(0, 120) };
    case 'set_deck':
      return { ...doc, deck: action.value.slice(0, 280) };
    case 'set_theme':
      return reflow(doc, action.value);
    case 'toggle_piece': {
      const ids = placedPieceIds(doc);
      if (ids.includes(action.piece.id)) {
        const blocks = doc.blocks
          .map((block) =>
            withPlacements(
              block,
              block.placements.filter((item) => item.pieceId !== action.piece.id),
            ),
          )
          .filter((block) => block.type === 'text' || block.placements.length > 0);
        const next = { ...doc, blocks, coverPieceId: doc.coverPieceId === action.piece.id ? null : doc.coverPieceId };
        return reflow(next, doc.themeKey);
      }
      if (ids.length >= MAX_PIECES_PER_CAPSULE) return doc;
      const newBlock: StudioBlock = {
        id: `${doc.revisionId}-new-${action.piece.id}`,
        type: 'spread',
        variant: 'full',
        config: {},
        placements: [placement(action.piece)],
      };
      const blocks: StudioBlock[] = [...doc.blocks, newBlock];
      return reflow({ ...doc, blocks, coverPieceId: doc.coverPieceId ?? action.piece.id }, doc.themeKey);
    }
    case 'move_piece':
      return reorder(doc, action.pieceId, action.direction);
    case 'set_hero':
      return promoteHero(doc, action.pieceId);
    case 'set_focal':
      return {
        ...doc,
        blocks: doc.blocks.map((block) =>
          withPlacements(
            block,
            block.placements.map((item) =>
              item.pieceId === action.pieceId
                ? { ...item, focalX: Math.max(0, Math.min(1, action.x)), focalY: Math.max(0, Math.min(1, action.y)) }
                : item,
            ),
          ),
        ),
      };
    case 'set_crop_mode':
      return {
        ...doc,
        blocks: doc.blocks.map((block) =>
          withPlacements(
            block,
            block.placements.map((item) =>
              item.pieceId === action.pieceId ? { ...item, cropMode: action.value } : item,
            ),
          ),
        ),
      };
    case 'set_alt_text':
      return {
        ...doc,
        blocks: doc.blocks.map((block) =>
          withPlacements(
            block,
            block.placements.map((item) =>
              item.pieceId === action.pieceId ? { ...item, altText: action.value.slice(0, 500) } : item,
            ),
          ),
        ),
      };
    case 'set_caption':
      return {
        ...doc,
        blocks: doc.blocks.map((block) =>
          withPlacements(
            block,
            block.placements.map((item) =>
              item.pieceId === action.pieceId
                ? { ...item, caption: action.value.trim() ? action.value.slice(0, 500) : undefined }
                : item,
            ),
          ),
        ),
      };
    case 'set_block_variant':
      return {
        ...doc,
        blocks: doc.blocks.map((block) => {
          if (block.id !== action.blockId) return block;
          const parsed = studioBlockSchema.safeParse({ ...block, variant: action.value });
          return parsed.success ? parsed.data : block;
        }),
      };
    case 'toggle_piece_group':
      return togglePieceGroup(doc, action.pieceId);
    case 'set_note': {
      const blocks: StudioBlock[] = doc.blocks.filter((block) => block.type !== 'text');
      if (action.value.trim())
        blocks.splice(Math.min(2, blocks.length), 0, {
          id: `${doc.revisionId}-note`,
          type: 'text',
          variant: doc.themeKey === 'monograph' ? 'lede' : 'note',
          config: { body: action.value.slice(0, 1000) },
          placements: [],
        });
      return { ...doc, blocks };
    }
    case 'set_palette': {
      const blocks: StudioBlock[] = doc.blocks.filter((block) => block.type !== 'palette');
      if (action.colors && action.colors.length >= 2) {
        blocks.push({
          id: `${doc.revisionId}-palette`,
          type: 'palette',
          variant: 'swatches',
          config: { colors: action.colors.slice(0, 5) },
          placements: [],
        });
      }
      return { ...doc, blocks };
    }
  }
}

/** Orders the three deterministic starting systems around the selected material. */
export function recommendedThemeKeys(pieces: Piece[]): StudioThemeKey[] {
  if (!pieces.length) return ['monograph', 'journal', 'poster'];
  const portrait = pieces.filter((piece) => (piece.asset?.height ?? 0) > (piece.asset?.width ?? 0)).length;
  const landscape = pieces.filter((piece) => (piece.asset?.width ?? 0) > (piece.asset?.height ?? 0)).length;
  if (pieces.length >= 7) return ['journal', 'monograph', 'poster'];
  if (landscape > portrait) return ['poster', 'journal', 'monograph'];
  return ['monograph', 'journal', 'poster'];
}
