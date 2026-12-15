import { cache } from 'react';
import {
  parsePublicWorldRow,
  PUBLIC_WORLD_SELECT,
  type StudioBlock,
  type StudioPlacement,
  type StudioThemeKey,
} from '@veyra/capsule-domain';

import { createPublicSupabaseClient } from '../lib/supabase-server';

export type ThemeKey = StudioThemeKey;
export type Placement = StudioPlacement;
export type Block = StudioBlock;
export type PublicPiece = {
  id: string;
  path: string;
  altText: string | null;
  origin: string;
  verification: string;
  sourceUrl: string | null;
  sourceCreator: string | null;
  sourcePlatform: string | null;
};
export type PublicCapsuleV2 = {
  id: string;
  slug: string;
  title: string;
  deck: string | null;
  themeKey: ThemeKey;
  coverPieceId: string;
  revisionId: string;
  publishedAt: string;
  blocks: Block[];
  pieces: PublicPiece[];
  presentationVariant: 'standard' | 'divider' | 'immersive';
};
export type PublicWorldV2 = {
  id: string;
  username: string;
  displayName: string | null;
  avatarPath: string | null;
  worldTitle: string;
  manifesto: string | null;
  themeKey: ThemeKey;
  backgroundColor: string | null;
  textColor: string | null;
  accentColor: string | null;
  displayTypeKey: string | null;
  bodyTypeKey: string | null;
  transitionStyle: string | null;
  openingCapsuleId: string | null;
  coverPiece: PublicPiece | null;
  capsules: PublicCapsuleV2[];
};

const PIECE_SELECT = `id, image_pieces ( default_alt_text, visual_assets (
  storage_path, origin_type, verification_level, source_url, source_creator_name, source_platform, status
) )`;

function one<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

async function fetchPieceRows(ids: string[]) {
  if (!ids.length) return [];
  const { data, error } = await createPublicSupabaseClient()
    .from('pieces')
    .select(PIECE_SELECT)
    .in('id', ids)
    .eq('status', 'active');
  if (error) throw error;
  return data ?? [];
}

function normalizePublicPieces(rows: Awaited<ReturnType<typeof fetchPieceRows>>): PublicPiece[] {
  return rows.flatMap((piece) => {
    const binding = one(piece.image_pieces);
    const asset = binding ? one(binding.visual_assets) : null;
    if (!binding || !asset || asset.status !== 'active') return [];
    return [
      {
        id: piece.id,
        path: asset.storage_path,
        altText: binding.default_alt_text,
        origin: asset.origin_type,
        verification: asset.verification_level,
        sourceUrl: asset.source_url,
        sourceCreator: asset.source_creator_name,
        sourcePlatform: asset.source_platform,
      },
    ];
  });
}

/** Two database queries for every World size: graph, then all referenced Pieces. */
export const getPublicWorldV2 = cache(async (rawUsername: string): Promise<PublicWorldV2 | null> => {
  const username = decodeURIComponent(rawUsername).replace(/^@/, '').toLowerCase();
  const { data, error } = await createPublicSupabaseClient()
    .from('profiles')
    .select(PUBLIC_WORLD_SELECT)
    .eq('username', username)
    .eq('is_published', true)
    .eq('profile_capsules.is_visible', true)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const normalized = parsePublicWorldRow(data);
  const pieceIds = [
    ...new Set([
      ...(normalized.coverPieceId ? [normalized.coverPieceId] : []),
      ...normalized.capsules.flatMap((capsule) =>
        capsule.document.blocks.flatMap((block) => block.placements.map((placement) => placement.pieceId)),
      ),
    ]),
  ];
  const pieces = normalizePublicPieces(await fetchPieceRows(pieceIds));
  const pieceMap = new Map(pieces.map((piece) => [piece.id, piece]));
  const capsules = normalized.capsules.map((capsule): PublicCapsuleV2 => {
    const capsulePieces = [
      ...new Set(capsule.document.blocks.flatMap((block) => block.placements.map((placement) => placement.pieceId))),
    ].flatMap((pieceId) => pieceMap.get(pieceId) ?? []);
    return {
      id: capsule.id,
      slug: capsule.slug,
      title: capsule.document.title,
      deck: capsule.document.deck || null,
      themeKey: capsule.document.themeKey,
      coverPieceId: capsule.document.coverPieceId!,
      revisionId: capsule.document.revisionId,
      publishedAt: capsule.publishedAt,
      blocks: capsule.document.blocks,
      pieces: capsulePieces,
      presentationVariant: capsule.presentationVariant,
    };
  });
  return {
    id: normalized.id,
    username: normalized.username,
    displayName: normalized.displayName,
    avatarPath: normalized.avatarPath,
    worldTitle: normalized.worldTitle,
    manifesto: normalized.manifesto,
    themeKey: normalized.themeKey,
    backgroundColor: normalized.backgroundColor,
    textColor: normalized.textColor,
    accentColor: normalized.accentColor,
    displayTypeKey: normalized.displayTypeKey,
    bodyTypeKey: normalized.bodyTypeKey,
    transitionStyle: normalized.transitionStyle,
    openingCapsuleId: normalized.openingCapsuleId,
    coverPiece: normalized.coverPieceId ? (pieceMap.get(normalized.coverPieceId) ?? null) : null,
    capsules,
  };
});

export const getPublicCapsulePageV2 = cache(async (username: string, slug: string) => {
  const world = await getPublicWorldV2(username);
  if (!world) return null;
  const capsule = world.capsules.find((item) => item.slug === decodeURIComponent(slug));
  return capsule ? { world, capsule } : null;
});
