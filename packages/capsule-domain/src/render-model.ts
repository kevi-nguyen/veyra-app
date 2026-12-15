import type { StudioBlock, StudioDocument, StudioPlacement } from './document';

export type RenderPiece = {
  id: string;
  path: string;
  altText?: string | null;
  origin: string;
  verification: string;
  sourceUrl?: string | null;
  sourceCreator?: string | null;
  sourcePlatform?: string | null;
};

export type RenderPlacement = StudioPlacement & {
  path: string | null;
  fallbackLabel: string;
  imageRole: 'content';
};

export type RenderBlock = StudioBlock extends infer Block
  ? Block extends StudioBlock
    ? Omit<Block, 'placements'> & { placements: RenderPlacement[]; sequenceColumns: 1 | 2 | 3 | null }
    : never
  : never;

export type ColophonEntry = {
  pieceId: string;
  label: string;
  origin: string;
  verification: string;
  sourceUrl: string | null;
  sourceCreator: string | null;
  sourcePlatform: string | null;
};

export type CapsuleRenderModel = {
  capsuleId: string;
  revisionId: string;
  themeKey: StudioDocument['themeKey'];
  header: { mode: 'normal' | 'hero-overlay'; title: string; deck: string | null; eyebrow: string };
  blocks: RenderBlock[];
  colophon: ColophonEntry[];
};

export function safePublicSourceUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed || !/^https?:\/\/[^\s]+$/i.test(trimmed)) return null;
  return trimmed;
}

export function buildCapsuleRenderModel(
  document: StudioDocument,
  pieces: readonly RenderPiece[],
  eyebrow = 'CAPSULE',
): CapsuleRenderModel {
  const pieceMap = new Map(pieces.map((piece) => [piece.id, piece]));
  const overlay = document.blocks.some((block) => block.type === 'hero' && block.variant === 'type-over-image');
  const blocks: RenderBlock[] = document.blocks.map((block) => ({
    ...block,
    placements: block.placements.map((placement) => {
      const piece = pieceMap.get(placement.pieceId);
      return {
        ...placement,
        path: piece?.path ?? null,
        fallbackLabel: piece?.altText || placement.altText || 'Image',
        imageRole: 'content' as const,
      };
    }),
    sequenceColumns:
      block.type !== 'sequence' ? null : block.variant === 'triptych' ? 3 : block.variant === 'pair' ? 2 : 1,
  }));
  const seen = new Set<string>();
  const colophon = document.blocks.flatMap((block) =>
    block.placements.flatMap((placement) => {
      if (seen.has(placement.pieceId)) return [];
      seen.add(placement.pieceId);
      const piece = pieceMap.get(placement.pieceId);
      if (!piece) return [];
      return [
        {
          pieceId: piece.id,
          label: placement.altText || piece.altText || 'Image',
          origin: piece.origin,
          verification: piece.verification,
          sourceUrl: safePublicSourceUrl(piece.sourceUrl),
          sourceCreator: piece.sourceCreator?.trim() || null,
          sourcePlatform: piece.sourcePlatform?.trim() || null,
        },
      ];
    }),
  );
  return {
    capsuleId: document.capsuleId,
    revisionId: document.revisionId,
    themeKey: document.themeKey,
    header: {
      mode: overlay ? 'hero-overlay' : 'normal',
      title: document.title || 'Untitled',
      deck: document.deck || null,
      eyebrow,
    },
    blocks,
    colophon,
  };
}

export function orderOpeningCapsule<T extends { id: string }>(capsules: T[], openingCapsuleId: string | null): T[] {
  if (!openingCapsuleId) return capsules;
  const opening = capsules.find((capsule) => capsule.id === openingCapsuleId);
  return opening ? [opening, ...capsules.filter((capsule) => capsule.id !== openingCapsuleId)] : capsules;
}
