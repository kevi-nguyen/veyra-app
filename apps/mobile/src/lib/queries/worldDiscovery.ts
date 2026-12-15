import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { track } from '@/lib/analytics';
import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

export type WorldStrand = 'featured' | 'following' | 'new';

export type WorldEntrance = {
  worldId: string;
  username: string;
  displayName: string | null;
  worldTitle: string;
  manifesto: string | null;
  avatarPath: string | null;
  capsuleId: string;
  capsuleSlug: string;
  capsuleTitle: string;
  themeKey: string;
  coverStoragePath: string | null;
  publishedAt: string;
  reason: string;
  rankPosition: number;
};

type Cursor = { rankPosition: number; publishedAt: string; worldId: string };
const PAGE_SIZE = 12;

type WorldEntranceRow = Database['public']['Functions']['discover_worlds']['Returns'][number];

function normalizeEntrance(row: WorldEntranceRow): WorldEntrance {
  return {
    worldId: String(row.world_id),
    username: String(row.username),
    displayName: row.display_name ? String(row.display_name) : null,
    worldTitle: String(row.world_title),
    manifesto: row.manifesto ? String(row.manifesto) : null,
    avatarPath: row.avatar_path ? String(row.avatar_path) : null,
    capsuleId: String(row.capsule_id),
    capsuleSlug: String(row.capsule_slug),
    capsuleTitle: String(row.capsule_title),
    themeKey: String(row.theme_key),
    coverStoragePath: row.cover_storage_path ? String(row.cover_storage_path) : null,
    publishedAt: String(row.published_at),
    reason: String(row.reason),
    rankPosition: Number(row.rank_position),
  };
}

export async function fetchWorldStrand(strand: WorldStrand, cursor?: Cursor): Promise<WorldEntrance[]> {
  const { data, error } = await supabase.rpc('discover_worlds', {
    p_strand: strand,
    p_limit: PAGE_SIZE,
    p_cursor_rank_position: cursor?.rankPosition,
    p_cursor_published_at: cursor?.publishedAt,
    p_cursor_world_id: cursor?.worldId,
  });
  if (error) throw error;
  return (data ?? []).map(normalizeEntrance);
}

export function useWorldStrand(strand: WorldStrand, enabled = true) {
  return useInfiniteQuery({
    queryKey: ['worlds', 'discover', strand],
    queryFn: ({ pageParam }) => fetchWorldStrand(strand, pageParam),
    initialPageParam: undefined as Cursor | undefined,
    enabled,
    getNextPageParam: (page) => {
      const last = page.at(-1);
      return page.length === PAGE_SIZE && last
        ? { rankPosition: last.rankPosition, publishedAt: last.publishedAt, worldId: last.worldId }
        : undefined;
    },
  });
}

export type WorldSearchResult = Pick<
  WorldEntrance,
  'worldId' | 'username' | 'displayName' | 'worldTitle' | 'manifesto' | 'avatarPath'
> & {
  resultType: 'world' | 'capsule';
  capsuleId: string | null;
  capsuleSlug: string | null;
  capsuleTitle: string | null;
};

export async function searchWorlds(query: string): Promise<WorldSearchResult[]> {
  const { data, error } = await supabase.rpc('search_public_catalog', { p_query: query.trim(), p_limit: 30 });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    worldId: row.world_id,
    username: row.username,
    displayName: row.display_name,
    worldTitle: row.world_title,
    manifesto: row.manifesto,
    avatarPath: row.avatar_path,
    resultType: row.result_type === 'capsule' ? 'capsule' : 'world',
    capsuleId: row.capsule_id,
    capsuleSlug: row.capsule_slug,
    capsuleTitle: row.capsule_title,
  }));
}

export function useWorldSearch(query: string, enabled = true) {
  const normalized = query.trim();
  return useQuery({
    queryKey: ['worlds', 'search', normalized.toLowerCase()],
    queryFn: () => searchWorlds(normalized),
    enabled: enabled && normalized.length >= 2,
  });
}

export function useCapsuleAppreciation(userId: string | null | undefined, capsuleId: string | undefined) {
  const client = useQueryClient();
  const key = ['appreciation', userId, capsuleId] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('capsule_appreciations')
        .select('capsule_id')
        .eq('user_id', userId!)
        .eq('capsule_id', capsuleId!)
        .maybeSingle();
      if (error) throw error;
      return data != null;
    },
    enabled: Boolean(userId && capsuleId),
  });
  const mutation = useMutation({
    mutationFn: async (appreciated: boolean) => {
      if (!userId || !capsuleId) throw new Error('Sign in to appreciate this Capsule.');
      const result = appreciated
        ? await supabase.from('capsule_appreciations').delete().eq('user_id', userId).eq('capsule_id', capsuleId)
        : await supabase.from('capsule_appreciations').insert({ user_id: userId, capsule_id: capsuleId });
      if (result.error) throw result.error;
      if (!appreciated) track('capsule_appreciated');
    },
    onMutate: async (appreciated) => {
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, !appreciated);
      return { appreciated };
    },
    onError: (_error, _appreciated, context) => client.setQueryData(key, context?.appreciated),
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: key }),
        client.invalidateQueries({ queryKey: ['recognition'] }),
      ]),
  });
  return { ...query, toggle: () => mutation.mutate(query.data ?? false), mutating: mutation.isPending };
}

export type RecognitionEvent = {
  type: 'appreciation' | 'follow';
  actorUsername: string | null;
  capsuleId: string | null;
  capsuleTitle: string | null;
  occurredAt: string;
};

export function useWorldRecognition(userId: string | undefined) {
  return useQuery({
    queryKey: ['recognition', userId],
    queryFn: async (): Promise<RecognitionEvent[]> => {
      const { data, error } = await supabase.rpc('world_recognition', { p_limit: 20 });
      if (error) throw error;
      return (data ?? []).map((row) => ({
        type: row.event_type === 'follow' ? 'follow' : 'appreciation',
        actorUsername: row.actor_username,
        capsuleId: row.capsule_id,
        capsuleTitle: row.capsule_title,
        occurredAt: row.occurred_at,
      }));
    },
    enabled: Boolean(userId),
  });
}
