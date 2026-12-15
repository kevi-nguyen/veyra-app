import { z } from 'zod';

import { studioDocumentSchema, type StudioDocument } from './document';
import { normalizeStudioThemeKey, type StudioThemeKey } from './grammar';
import { orderOpeningCapsule } from './render-model';

const oneOrArray = <T extends z.ZodTypeAny>(schema: T) =>
  z
    .union([schema, z.array(schema)])
    .nullable()
    .optional();

const placementRow = z.object({
  piece_id: z.string().uuid(),
  position: z.number(),
  crop_mode: z.string().nullable(),
  focal_x: z.number().nullable(),
  focal_y: z.number().nullable(),
  caption: z.string().nullable(),
  alt_text: z.string().nullable(),
});
const blockRow = z.object({
  id: z.string(),
  block_type: z.string(),
  position: z.number(),
  variant: z.string().nullable(),
  config: z.unknown(),
  capsule_block_pieces: z.array(placementRow).nullable().optional(),
});
const revisionRow = z.object({
  id: z.string().uuid(),
  title: z.string(),
  deck: z.string().nullable(),
  theme_key: z.string().nullable(),
  cover_piece_id: z.string().uuid().nullable(),
  published_at: z.string().nullable().optional(),
  updated_at: z.string().optional(),
  capsule_blocks: z.array(blockRow).nullable().optional(),
});
const capsuleRow = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  current_published_revision_id: z.string().uuid().nullable().optional(),
  capsule_revisions: oneOrArray(revisionRow),
});
const profileCapsuleRow = z.object({
  capsule_id: z.string().uuid(),
  position: z.number(),
  presentation_variant: z.string().nullable(),
  capsules: oneOrArray(capsuleRow),
});
const settingsRow = z.object({
  theme_key: z.string().nullable(),
  cover_piece_id: z.string().uuid().nullable(),
  opening_capsule_id: z.string().uuid().nullable(),
  background_color: z.string().nullable(),
  text_color: z.string().nullable(),
  accent_color: z.string().nullable(),
  display_type_key: z.string().nullable(),
  body_type_key: z.string().nullable(),
  transition_style: z.string().nullable(),
});
const publicWorldRow = z.object({
  id: z.string().uuid(),
  username: z.string(),
  display_name: z.string().nullable(),
  avatar_path: z.string().nullable(),
  world_title: z.string().nullable(),
  manifesto: z.string().nullable(),
  world_settings: oneOrArray(settingsRow),
  profile_capsules: z.array(profileCapsuleRow).nullable().optional(),
});

function one<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

export function parseCapsuleDocumentRow(input: unknown): {
  document: StudioDocument;
  slug: string;
  publishedAt: string;
  updatedAt: string;
  isPublished: boolean;
} {
  const row = capsuleRow.parse(input);
  const revision = one(row.capsule_revisions);
  if (!revision) throw new Error('Published revision unavailable.');
  const blocks = (revision.capsule_blocks ?? [])
    .sort((a, b) => a.position - b.position)
    .map((block) => ({
      id: block.id,
      type: block.block_type,
      variant: block.variant,
      config: block.config,
      placements: (block.capsule_block_pieces ?? [])
        .sort((a, b) => a.position - b.position)
        .map((placement) => ({
          pieceId: placement.piece_id,
          focalX: placement.focal_x ?? 0.5,
          focalY: placement.focal_y ?? 0.5,
          cropMode: placement.crop_mode ?? 'cover',
          altText: placement.alt_text ?? '',
          ...(placement.caption ? { caption: placement.caption } : {}),
        })),
    }));
  return {
    document: studioDocumentSchema.parse({
      capsuleId: row.id,
      revisionId: revision.id,
      title: revision.title,
      deck: revision.deck ?? '',
      themeKey: revision.theme_key ?? 'monograph',
      coverPieceId: revision.cover_piece_id,
      blocks,
    }),
    slug: row.slug,
    publishedAt: revision.published_at ?? '',
    updatedAt: revision.updated_at ?? '',
    isPublished: row.current_published_revision_id != null,
  };
}

export type NormalizedWorldCapsule = {
  id: string;
  slug: string;
  document: StudioDocument;
  publishedAt: string;
  presentationVariant: 'standard' | 'divider' | 'immersive';
};
export type NormalizedPublicWorld = {
  id: string;
  username: string;
  displayName: string | null;
  avatarPath: string | null;
  worldTitle: string;
  manifesto: string | null;
  themeKey: StudioThemeKey;
  backgroundColor: string | null;
  textColor: string | null;
  accentColor: string | null;
  displayTypeKey: string | null;
  bodyTypeKey: string | null;
  transitionStyle: string | null;
  openingCapsuleId: string | null;
  coverPieceId: string | null;
  capsules: NormalizedWorldCapsule[];
};

export function parsePublicWorldRow(input: unknown): NormalizedPublicWorld {
  const profile = publicWorldRow.parse(input);
  const settings = one(profile.world_settings);
  const capsules = (profile.profile_capsules ?? [])
    .sort((a, b) => a.position - b.position)
    .flatMap((item) => {
      const capsule = one(item.capsules);
      if (!capsule) return [];
      const normalized = parseCapsuleDocumentRow(capsule);
      const presentationVariant: NormalizedWorldCapsule['presentationVariant'] =
        item.presentation_variant === 'divider' || item.presentation_variant === 'immersive'
          ? item.presentation_variant
          : 'standard';
      return [{ id: capsule.id, ...normalized, presentationVariant }];
    });
  const ordered = orderOpeningCapsule(capsules, settings?.opening_capsule_id ?? null);
  return {
    id: profile.id,
    username: profile.username,
    displayName: profile.display_name,
    avatarPath: profile.avatar_path,
    worldTitle: profile.world_title || profile.display_name || `@${profile.username}`,
    manifesto: profile.manifesto,
    themeKey: normalizeStudioThemeKey(settings?.theme_key ?? ordered[0]?.document.themeKey),
    backgroundColor: settings?.background_color ?? null,
    textColor: settings?.text_color ?? null,
    accentColor: settings?.accent_color ?? null,
    displayTypeKey: settings?.display_type_key ?? null,
    bodyTypeKey: settings?.body_type_key ?? null,
    transitionStyle: settings?.transition_style ?? null,
    openingCapsuleId: settings?.opening_capsule_id ?? null,
    coverPieceId: settings?.cover_piece_id ?? null,
    capsules: ordered,
  };
}

export const PUBLIC_WORLD_SELECT = `id, username, display_name, avatar_path, world_title, manifesto,
  world_settings ( theme_key, cover_piece_id, opening_capsule_id, background_color, text_color, accent_color, display_type_key, body_type_key, transition_style ),
  profile_capsules!profile_capsules_user_id_fkey (
    capsule_id, position, presentation_variant,
    capsules!profile_capsules_capsule_id_fkey (
      id, slug, capsule_revisions!capsules_current_published_fkey (
        id, title, deck, theme_key, cover_piece_id, published_at,
        capsule_blocks ( id, block_type, position, variant, config,
          capsule_block_pieces ( piece_id, position, crop_mode, focal_x, focal_y, caption, alt_text )
        )
      )
    )
  )`;
