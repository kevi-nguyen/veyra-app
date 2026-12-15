import { z } from 'zod';

import {
  BLOCK_VARIANTS,
  CROP_MODES,
  MAX_BLOCKS_PER_CAPSULE,
  MAX_PIECES_PER_CAPSULE,
  MIN_PIECES_TO_PUBLISH,
  STUDIO_THEME_KEYS,
} from './grammar';

export const studioPlacementSchema = z.object({
  pieceId: z.string().uuid(),
  focalX: z.number().min(0).max(1),
  focalY: z.number().min(0).max(1),
  cropMode: z.enum(CROP_MODES),
  altText: z.string().max(500),
  caption: z.string().max(500).optional(),
});

const mediaConfigSchema = z.object({}).strict();
const mediaBlockBase = {
  id: z.string().min(1),
  config: mediaConfigSchema,
};

export const studioBlockSchema = z.discriminatedUnion('type', [
  z.object({
    ...mediaBlockBase,
    type: z.literal('hero'),
    variant: z.enum(BLOCK_VARIANTS.hero),
    placements: z.array(studioPlacementSchema).length(1),
  }),
  z.object({
    ...mediaBlockBase,
    type: z.literal('spread'),
    variant: z.enum(BLOCK_VARIANTS.spread),
    placements: z.array(studioPlacementSchema).length(1),
  }),
  z.object({
    ...mediaBlockBase,
    type: z.literal('sequence'),
    variant: z.enum(BLOCK_VARIANTS.sequence),
    placements: z.array(studioPlacementSchema).min(1).max(3),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('text'),
    variant: z.enum(BLOCK_VARIANTS.text),
    config: z.object({ body: z.string().min(1).max(1000) }).strict(),
    placements: z.array(studioPlacementSchema).length(0),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('palette'),
    variant: z.enum(BLOCK_VARIANTS.palette),
    config: z
      .object({
        colors: z
          .array(z.string().regex(/^#[0-9a-fA-F]{6}$/))
          .min(2)
          .max(5),
      })
      .strict(),
    placements: z.array(studioPlacementSchema).length(0),
  }),
]);

export type StudioPlacement = z.infer<typeof studioPlacementSchema>;
export type StudioBlock = z.infer<typeof studioBlockSchema>;

const documentShape = {
  capsuleId: z.string().uuid(),
  revisionId: z.string().uuid(),
  deck: z.string().max(280),
  themeKey: z.enum(STUDIO_THEME_KEYS),
  coverPieceId: z.string().uuid().nullable(),
  blocks: z.array(studioBlockSchema).max(MAX_BLOCKS_PER_CAPSULE),
};

function documentWithTitle(title: z.ZodString) {
  return z.object({ ...documentShape, title }).superRefine((doc, ctx) => {
    const placements = doc.blocks.flatMap((block: StudioBlock) => block.placements);
    if (placements.length > MAX_PIECES_PER_CAPSULE) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['blocks'], message: 'Too many placed Pieces.' });
    }
    const ids = placements.map((placement: StudioPlacement) => placement.pieceId);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['blocks'], message: 'A Piece may be placed only once.' });
    }
    if (doc.coverPieceId && !ids.includes(doc.coverPieceId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['coverPieceId'],
        message: 'The hero must be in the Capsule.',
      });
    }
  });
}

export const studioDocumentSchema = documentWithTitle(z.string().trim().min(1).max(120));
export const studioRecoverySchema = documentWithTitle(z.string().max(120));

export type StudioDocument = z.infer<typeof studioDocumentSchema>;

export const draftRecoveryEnvelopeSchema = z.object({
  schemaVersion: z.literal(1),
  capsuleId: z.string().uuid(),
  revisionId: z.string().uuid(),
  writtenAt: z.string().datetime(),
  document: studioRecoverySchema,
});
export type DraftRecoveryEnvelope = z.infer<typeof draftRecoveryEnvelopeSchema>;

export const studioPublicationSchema = studioDocumentSchema.superRefine((doc, ctx) => {
  const placements = doc.blocks.flatMap((block) => block.placements);
  const uniquePieces = new Set(placements.map((item) => item.pieceId));
  if (doc.blocks.length < 1) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['blocks'], message: 'Add at least one block.' });
  }
  if (uniquePieces.size < MIN_PIECES_TO_PUBLISH) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['blocks'],
      message: `Choose at least ${MIN_PIECES_TO_PUBLISH} Pieces before publishing.`,
    });
  }
  const hero = doc.blocks.find((block) => block.type === 'hero')?.placements[0]?.pieceId;
  if (!doc.coverPieceId || hero !== doc.coverPieceId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['coverPieceId'],
      message: 'Choose the authored hero as cover.',
    });
  }
  placements.forEach((placement, index) => {
    const alt = placement.altText.trim().toLowerCase();
    if (!alt || alt === 'image in this capsule' || alt === 'image') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['placements', index],
        message: 'Meaningful alt text required.',
      });
    }
  });
});

export type SaveBlockPayload = StudioBlock extends infer Block
  ? Block extends StudioBlock
    ? Omit<Block, 'id'>
    : never
  : never;
