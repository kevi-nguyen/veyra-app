import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { parseCapsuleDocumentRow, parsePublicWorldRow, PUBLIC_WORLD_SELECT } from '@veyra/capsule-domain';

import type { Piece } from '@/lib/queries/pieces';
import { normalizePiece } from '@/lib/queries/pieces';
import { supabase } from '@/lib/supabase';
import type { StudioDocument, StudioThemeKey } from '@/studio/document';

export type PublishedCapsule = {
  id: string;
  slug: string;
  publishedAt: string;
  doc: StudioDocument;
  pieces: Piece[];
  presentationVariant: 'standard' | 'divider' | 'immersive';
};

export type PublicWorld = {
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
  coverPiece: Piece | null;
  capsules: PublishedCapsule[];
};

const PUBLISHED_SELECT = `id, slug, current_published_revision_id,
  capsule_revisions!capsules_current_published_fkey (
    id, title, deck, theme_key, cover_piece_id, published_at,
    capsule_blocks (
      id, block_type, position, variant, config,
      capsule_block_pieces ( piece_id, position, crop_mode, focal_x, focal_y, caption, alt_text )
    )
  )`;

const PIECE_SELECT = `id, kind, status, created_at,
  image_pieces ( default_alt_text, visual_assets (
    id, user_id, storage_path, width, height, blur_hash, origin_type,
    verification_level, source_url, source_creator_name, source_platform,
    ai_tool, parent_asset_id, status, created_at, updated_at
  ) )`;

function one<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

async function piecesFor(doc: StudioDocument): Promise<Piece[]> {
  const ids = [...new Set(doc.blocks.flatMap((block) => block.placements.map((placement) => placement.pieceId)))];
  return piecesByIds(ids);
}

async function piecesByIds(ids: string[]): Promise<Piece[]> {
  if (!ids.length) return [];
  const { data, error } = await supabase.from('pieces').select(PIECE_SELECT).in('id', ids).eq('status', 'active');
  if (error) throw error;
  return (data ?? []).map((row) => normalizePiece(row));
}

function normalizeUsername(value: string): string {
  return decodeURIComponent(value).replace(/^@/, '').toLowerCase();
}

export async function fetchPublishedCapsule(capsuleId: string): Promise<PublishedCapsule | null> {
  const { data, error } = await supabase.from('capsules').select(PUBLISHED_SELECT).eq('id', capsuleId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const parsed = parseCapsuleDocumentRow(data);
  return {
    id: data.id,
    slug: data.slug,
    doc: parsed.document,
    publishedAt: parsed.publishedAt,
    pieces: await piecesFor(parsed.document),
    presentationVariant: 'standard',
  };
}

export async function fetchPublishedCapsuleBySlug(userId: string, slug: string): Promise<PublishedCapsule | null> {
  const { data, error } = await supabase
    .from('capsules')
    .select(PUBLISHED_SELECT)
    .eq('user_id', userId)
    .eq('slug', decodeURIComponent(slug))
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const parsed = parseCapsuleDocumentRow(data);
  return {
    id: data.id,
    slug: data.slug,
    doc: parsed.document,
    publishedAt: parsed.publishedAt,
    pieces: await piecesFor(parsed.document),
    presentationVariant: 'standard',
  };
}

async function fetchWorld(rawUsername: string, publicOnly: boolean): Promise<PublicWorld | null> {
  const username = normalizeUsername(rawUsername);
  let profileQuery = supabase
    .from('profiles')
    .select(PUBLIC_WORLD_SELECT)
    .eq('username', username)
    .eq('profile_capsules.is_visible', true);
  if (publicOnly) profileQuery = profileQuery.eq('is_published', true);
  const { data: profile, error } = await profileQuery.maybeSingle();
  if (error) throw error;
  if (!profile) return null;
  const parsed = parsePublicWorldRow(profile);
  const pieceIds = [
    ...new Set([
      ...(parsed.coverPieceId ? [parsed.coverPieceId] : []),
      ...parsed.capsules.flatMap((capsule) =>
        capsule.document.blocks.flatMap((block) => block.placements.map((placement) => placement.pieceId)),
      ),
    ]),
  ];
  const pieces = await piecesByIds(pieceIds);
  const pieceMap = new Map(pieces.map((piece) => [piece.id, piece]));
  const capsules: PublishedCapsule[] = parsed.capsules.map((capsule) => ({
    id: capsule.id,
    slug: capsule.slug,
    publishedAt: capsule.publishedAt,
    doc: capsule.document,
    pieces: [
      ...new Set(capsule.document.blocks.flatMap((block) => block.placements.map((placement) => placement.pieceId))),
    ].flatMap((pieceId) => pieceMap.get(pieceId) ?? []),
    presentationVariant: capsule.presentationVariant,
  }));
  return {
    id: parsed.id,
    username: parsed.username,
    displayName: parsed.displayName,
    avatarPath: parsed.avatarPath,
    worldTitle: parsed.worldTitle,
    manifesto: parsed.manifesto,
    themeKey: parsed.themeKey,
    backgroundColor: parsed.backgroundColor,
    textColor: parsed.textColor,
    accentColor: parsed.accentColor,
    displayTypeKey: parsed.displayTypeKey,
    bodyTypeKey: parsed.bodyTypeKey,
    transitionStyle: parsed.transitionStyle,
    openingCapsuleId: parsed.openingCapsuleId,
    coverPiece: parsed.coverPieceId ? (pieceMap.get(parsed.coverPieceId) ?? null) : null,
    capsules,
  };
}

export function fetchPublicWorld(rawUsername: string): Promise<PublicWorld | null> {
  return fetchWorld(rawUsername, true);
}

export function fetchOwnWorld(rawUsername: string): Promise<PublicWorld | null> {
  return fetchWorld(rawUsername, false);
}

export function usePublicWorld(username: string | undefined) {
  return useQuery({ queryKey: ['world', username], queryFn: () => fetchPublicWorld(username!), enabled: !!username });
}

export function useOwnWorld(username: string | undefined) {
  return useQuery({
    queryKey: ['world', 'own', username],
    queryFn: () => fetchOwnWorld(username!),
    enabled: !!username,
  });
}

export function usePublishedCapsule(userId: string | undefined, slug: string | undefined) {
  return useQuery({
    queryKey: ['world', userId, 'capsule', slug],
    queryFn: () => fetchPublishedCapsuleBySlug(userId!, slug!),
    enabled: !!userId && !!slug,
  });
}

export type OwnWorldSettings = {
  worldTitle: string;
  manifesto: string;
  themeKey: StudioThemeKey;
  coverPieceId: string | null;
  openingCapsuleId: string | null;
  backgroundColor: string | null;
  textColor: string | null;
  accentColor: string | null;
  displayTypeKey: string;
  bodyTypeKey: string;
  transitionStyle: string;
  isPublished: boolean;
};

export async function fetchOwnWorldSettings(userId: string): Promise<OwnWorldSettings> {
  const { data, error } = await supabase
    .from('profiles')
    .select(
      'world_title, manifesto, is_published, world_settings ( theme_key, cover_piece_id, opening_capsule_id, background_color, text_color, accent_color, display_type_key, body_type_key, transition_style )',
    )
    .eq('id', userId)
    .single();
  if (error) throw error;
  return {
    worldTitle: data.world_title ?? '',
    manifesto: data.manifesto ?? '',
    themeKey: (one(data.world_settings)?.theme_key ?? 'monograph') as StudioThemeKey,
    coverPieceId: one(data.world_settings)?.cover_piece_id ?? null,
    openingCapsuleId: one(data.world_settings)?.opening_capsule_id ?? null,
    backgroundColor: one(data.world_settings)?.background_color ?? null,
    textColor: one(data.world_settings)?.text_color ?? null,
    accentColor: one(data.world_settings)?.accent_color ?? null,
    displayTypeKey: one(data.world_settings)?.display_type_key ?? 'editorial',
    bodyTypeKey: one(data.world_settings)?.body_type_key ?? 'system',
    transitionStyle: one(data.world_settings)?.transition_style ?? 'fade',
    isPublished: data.is_published,
  };
}

export function useOwnWorldSettings(userId: string | undefined) {
  return useQuery({
    queryKey: ['world', 'settings', userId],
    queryFn: () => fetchOwnWorldSettings(userId!),
    enabled: !!userId,
  });
}

export function useSaveWorldSettings(userId: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (settings: Omit<OwnWorldSettings, 'isPublished'>) => {
      if (!userId) throw new Error('Authentication required.');
      const { error } = await supabase.rpc('save_world_settings', {
        p_world_title: settings.worldTitle,
        p_manifesto: settings.manifesto,
        p_theme_key: settings.themeKey,
        p_cover_piece_id: settings.coverPieceId,
        p_opening_capsule_id: settings.openingCapsuleId,
        p_background_color: settings.backgroundColor,
        p_text_color: settings.textColor,
        p_accent_color: settings.accentColor,
        p_display_type_key: settings.displayTypeKey,
        p_body_type_key: settings.bodyTypeKey,
        p_transition_style: settings.transitionStyle,
      });
      if (error) throw error;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['world'] }),
  });
}

export function useUnpublishWorld() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('unpublish_world');
      if (error) throw error;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['world'] }),
  });
}

export function useReorderProfileCapsules() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (capsuleIds: string[]) => {
      const { error } = await supabase.rpc('reorder_profile_capsules', { p_capsule_ids: capsuleIds });
      if (error) throw error;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['world'] }),
  });
}

export function useSaveCapsulePresentations() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (capsules: Pick<PublishedCapsule, 'id' | 'presentationVariant'>[]) => {
      const { error } = await supabase.rpc('save_capsule_presentations', {
        p_presentations: capsules.map((capsule) => ({
          capsuleId: capsule.id,
          presentationVariant: capsule.presentationVariant,
        })),
      });
      if (error) throw error;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['world'] }),
  });
}
