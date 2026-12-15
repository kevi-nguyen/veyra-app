import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';

/**
 * The viewer's blocked user ids. RLS restricts blocks to the blocker, so this
 * only ever returns the caller's own list. Exclusion from Worlds discovery
 * and search is enforced server-side; this helper exposes local management.
 */
export async function fetchBlockedIds(): Promise<Set<string>> {
  const { data, error } = await supabase.from('blocks').select('blocked_id');
  if (error) throw error;
  return new Set(data.map((row) => row.blocked_id));
}

/** Blocked state + toggle for one user, mirroring the useFollowRecord shape. */
export function useBlock(blockerId: string | null | undefined, blockedId: string | null | undefined) {
  const queryClient = useQueryClient();
  const key = ['block', blockerId, blockedId] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('blocks')
        .select('blocked_id')
        .eq('blocker_id', blockerId!)
        .eq('blocked_id', blockedId!)
        .maybeSingle();
      if (error) throw error;
      return data != null;
    },
    enabled: Boolean(blockerId && blockedId && blockerId !== blockedId),
  });
  const mutation = useMutation({
    mutationFn: async (blocked: boolean) => {
      if (!blockerId || !blockedId) throw new Error('Sign in to block users.');
      const result = blocked
        ? await supabase.from('blocks').delete().eq('blocker_id', blockerId).eq('blocked_id', blockedId)
        : await supabase.from('blocks').insert({ blocker_id: blockerId, blocked_id: blockedId });
      if (result.error) throw result.error;
    },
    onMutate: async (blocked) => {
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData(key, !blocked);
      return { blocked };
    },
    onError: (_error, _blocked, context) => queryClient.setQueryData(key, context?.blocked),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: ['worlds'] }),
        queryClient.invalidateQueries({ queryKey: ['world'] }),
      ]),
  });
  return { ...query, toggle: () => mutation.mutate(query.data ?? false), mutating: mutation.isPending };
}
