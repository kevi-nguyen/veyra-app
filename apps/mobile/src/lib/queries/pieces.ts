/** Owner-scoped Piece queries and transactional creation commands. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/lib/auth';
import { track } from '@/lib/analytics';
import { slugify } from '@/lib/slug';
import { supabase } from '@/lib/supabase';
import { VISUAL_ASSET_COLUMNS, type VisualAsset } from '@/lib/upload';

const UNIQUE_VIOLATION = '23505';

/** A library Piece: identity + its backing asset (media + provenance). */
export type Piece = {
  id: string;
  kind: string;
  status: string;
  created_at: string;
  defaultAltText: string | null;
  /** Null only if the image binding/asset was somehow removed out from under it. */
  asset: VisualAsset | null;
};

const PIECE_SELECT = `id, kind, status, created_at, image_pieces ( default_alt_text, visual_assets ( ${VISUAL_ASSET_COLUMNS} ) )`;

/** Tolerate PostgREST returning an embed as either an object or a single-element array. */
function firstOf<T>(value: T | T[] | null | undefined): T | null {
  if (value == null) {
    return null;
  }
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export function normalizePiece(row: {
  id: string;
  kind: string;
  status: string;
  created_at: string;
  image_pieces: unknown;
}): Piece {
  const binding = firstOf(row.image_pieces) as {
    default_alt_text: string | null;
    visual_assets: VisualAsset | VisualAsset[] | null;
  } | null;
  const asset = binding ? firstOf(binding.visual_assets) : null;
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    created_at: row.created_at,
    defaultAltText: binding?.default_alt_text ?? null,
    asset: asset ?? null,
  };
}

export async function fetchUserPieces(userId: string): Promise<Piece[]> {
  const { data, error } = await supabase
    .from('pieces')
    .select(PIECE_SELECT)
    .eq('user_id', userId)
    .eq('status', 'active')
    .order('created_at', { ascending: false });
  if (error) {
    throw error;
  }
  return (data ?? []).map((row) => normalizePiece(row));
}

/** The signed-in user's private Piece library, newest first. */
export function useUserPieces(userId: string | null | undefined) {
  return useQuery({
    queryKey: ['pieces', 'own', userId],
    queryFn: () => fetchUserPieces(userId!),
    enabled: userId != null,
  });
}

/**
 * Assets the caller uploaded that no live row uses yet — the persistent
 * recovery signal for a Studio import that uploaded the `visual_asset` but then
 * failed `create_image_piece`. With no `image_pieces` binding the 0011 enqueue
 * trigger never fired, so nothing else would reclaim them; without this query
 * they would only be recoverable while `add.tsx` stayed mounted. Backed by the
 * owner-scoped `list_import_orphans` RPC (0014). Finish one by wrapping it via
 * `useCreateImagePiece` (idempotent), which then moves it into the library.
 */
export async function fetchImportOrphans(): Promise<VisualAsset[]> {
  const { data, error } = await supabase.rpc('list_import_orphans', { p_limit: 20 });
  if (error) {
    throw error;
  }
  return (data ?? []) as VisualAsset[];
}

export function useImportOrphans(userId: string | null | undefined) {
  return useQuery({
    queryKey: ['pieces', 'import-orphans', userId],
    queryFn: fetchImportOrphans,
    enabled: userId != null,
  });
}

/**
 * Wrap an already-uploaded asset as an image Piece (atomic + idempotent per
 * asset via the 0013 RPC). The caller uploads the asset first (useUploadAsset),
 * then hands the asset id here — a failed piece insert can't leave an orphan
 * split, and a retried call returns the existing Piece.
 */
export function useCreateImagePiece() {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  return useMutation({
    mutationFn: async ({
      assetId,
      defaultAltText,
    }: {
      assetId: string;
      defaultAltText?: string | null;
    }): Promise<string> => {
      const { data, error } = await supabase.rpc('create_image_piece', {
        p_asset_id: assetId,
        p_default_alt_text: defaultAltText ?? undefined,
      });
      if (error) {
        throw error;
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pieces', 'own', userId] });
      // Wrapping an asset resolves it as an import orphan.
      queryClient.invalidateQueries({ queryKey: ['pieces', 'import-orphans', userId] });
    },
  });
}

/**
 * Delete a Piece. The 0011 enqueue trigger fires on the image_pieces cascade to
 * queue storage cleanup (drained by the P3 worker); RLS restricts the delete to
 * the owner. `on delete no action` still blocks deletion while the Piece is
 * placed in a Capsule block, surfacing as a 23503 the caller can message.
 */
export function useDeletePiece() {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  return useMutation({
    mutationFn: async (pieceId: string): Promise<void> => {
      const { error } = await supabase.from('pieces').delete().eq('id', pieceId);
      if (error) {
        throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pieces', 'own', userId] });
    },
  });
}

export type PieceProvenancePatch = {
  sourceUrl?: string | null;
  sourceCreatorName?: string | null;
  sourcePlatform?: string | null;
};

/** Owner-only, in-place source repair. Explicit null clears a field; omission preserves it. */
export function useUpdatePieceProvenance() {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  return useMutation({
    mutationFn: async ({ pieceId, patch }: { pieceId: string; patch: PieceProvenancePatch }) => {
      const payload: Record<string, string | null> = {};
      if ('sourceUrl' in patch) payload.sourceUrl = patch.sourceUrl ?? null;
      if ('sourceCreatorName' in patch) payload.sourceCreatorName = patch.sourceCreatorName ?? null;
      if ('sourcePlatform' in patch) payload.sourcePlatform = patch.sourcePlatform ?? null;
      const { data, error } = await supabase.rpc('update_piece_provenance', { p_piece_id: pieceId, p_patch: payload });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pieces', 'own', userId] });
      queryClient.invalidateQueries({ queryKey: ['studio'] });
      queryClient.invalidateQueries({ queryKey: ['world'] });
    },
  });
}

/** Create a Capsule and its first private revision atomically. */
export function useCreateDraftCapsule() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useMutation({
    mutationFn: async ({ title }: { title: string }): Promise<string> => {
      const countResult = userId
        ? await supabase
            .from('capsules')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', userId)
            .eq('status', 'active')
        : { count: null };
      // A slug collision rolls the atomic command back before retry.
      const baseSlug = slugify(title, 'capsule');
      for (const slug of [baseSlug, `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`]) {
        const { data, error } = await supabase.rpc('create_draft_capsule', {
          p_slug: slug,
          p_title: title,
        });
        if (!error) {
          if (countResult.count === 0) track('first_capsule_started');
          if (countResult.count != null && countResult.count > 0) track('second_capsule_started');
          return data;
        }
        if (error.code !== UNIQUE_VIOLATION) {
          throw error;
        }
      }
      throw new Error('Could not start the draft. Try again.');
    },
  });
}
