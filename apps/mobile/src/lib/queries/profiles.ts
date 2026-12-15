/** Identity queries used by profile editing. */
import { useQuery } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';

export type ProfileViewData = {
  id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  avatar_path: string | null;
};

/** Null when no profile has claimed `username` (→ "profile unavailable"). */
export async function fetchProfileView(username: string): Promise<ProfileViewData | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, display_name, bio, avatar_path')
    .eq('username', username)
    .maybeSingle();
  if (error) {
    throw error;
  }
  if (!data?.username) {
    return null;
  }
  return {
    id: data.id,
    username: data.username,
    display_name: data.display_name,
    bio: data.bio,
    avatar_path: data.avatar_path,
  };
}

export function useProfileView(username: string | null | undefined) {
  return useQuery({
    queryKey: ['profile', 'view', username],
    queryFn: () => fetchProfileView(username!),
    enabled: username != null,
  });
}

/** Update the owner's display name and bio. */
export async function updateProfile(
  userId: string,
  fields: { display_name: string | null; bio: string | null },
): Promise<void> {
  const { error } = await supabase.from('profiles').update(fields).eq('id', userId);
  if (error) {
    throw error;
  }
}
