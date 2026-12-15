import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { track } from '@/lib/analytics';
import { supabase } from '@/lib/supabase';

/** Quiet World follow state. Counts are intentionally never fetched. */
export function useUserFollow(followerId: string | null | undefined, followingId: string | null | undefined) {
  const queryClient = useQueryClient();
  const key = ['follow', 'world', followerId, followingId] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('follows')
        .select('following_id')
        .eq('follower_id', followerId!)
        .eq('following_id', followingId!)
        .maybeSingle();
      if (error) throw error;
      return data != null;
    },
    enabled: Boolean(followerId && followingId && followerId !== followingId),
  });
  const mutation = useMutation({
    mutationFn: async (followed: boolean) => {
      if (!followerId || !followingId) throw new Error('Sign in to follow this World.');
      const result = followed
        ? await supabase.from('follows').delete().eq('follower_id', followerId).eq('following_id', followingId)
        : await supabase.from('follows').insert({ follower_id: followerId, following_id: followingId });
      if (result.error) throw result.error;
      if (!followed) track('world_followed');
    },
    onMutate: async (followed) => {
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData(key, !followed);
      return { followed };
    },
    onError: (_error, _followed, context) => queryClient.setQueryData(key, context?.followed),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: ['worlds', 'discover'] }),
      ]),
  });
  return { ...query, toggle: () => mutation.mutate(query.data ?? false), mutating: mutation.isPending };
}
