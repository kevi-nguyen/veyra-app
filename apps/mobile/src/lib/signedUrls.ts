/** Batched, expiry-aware signed URLs for the private media bucket. */
import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export const SIGNED_URL_TTL_SECONDS = 60 * 60;

/**
 * Treat cached URLs as expired this long before they actually are, so an
 * image that starts loading right at the boundary still has a valid token.
 */
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

type CacheEntry = { url: string; expiresAt: number };

const cache = new Map<string, CacheEntry>();

// A signed URL keeps working after logout (the token is baked into the URL),
// so a cached URL for a private image must not survive an account switch on
// this device. Auth state changes flush the cache; the react-query layer is
// partitioned by viewer via its query keys.
supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
    cache.clear();
  }
});

function cachedUrl(path: string): string | null {
  const entry = cache.get(path);
  if (entry && entry.expiresAt - REFRESH_MARGIN_MS > Date.now()) {
    return entry.url;
  }
  return null;
}

/**
 * Resolve signed URLs for `paths` (storage object names, e.g.
 * `<user_id>/asset-x.jpg`). Cached entries are reused; the rest are signed in
 * one `createSignedUrls` call. Paths the caller may not read map to null.
 */
export async function getSignedUrls(paths: string[]): Promise<Map<string, string | null>> {
  const result = new Map<string, string | null>();
  const missing: string[] = [];
  for (const path of paths) {
    const url = cachedUrl(path);
    result.set(path, url);
    if (url === null && !missing.includes(path)) {
      missing.push(path);
    }
  }
  if (missing.length === 0) {
    return result;
  }

  const signedAt = Date.now();
  const { data, error } = await supabase.storage.from('media').createSignedUrls(missing, SIGNED_URL_TTL_SECONDS);
  if (error) {
    throw error;
  }
  for (const item of data) {
    // Per-path failures (RLS denied, object gone) come back as item.error.
    if (item.path && item.signedUrl && !item.error) {
      cache.set(item.path, { url: item.signedUrl, expiresAt: signedAt + SIGNED_URL_TTL_SECONDS * 1000 });
      result.set(item.path, item.signedUrl);
    }
  }
  return result;
}

/** Single-path convenience over getSignedUrls. */
export async function getSignedUrl(path: string): Promise<string | null> {
  const urls = await getSignedUrls([path]);
  return urls.get(path) ?? null;
}

/**
 * Refetch before the cache margin so a screen that stays mounted across the
 * expiry window picks up fresh URLs on its next mount/focus.
 */
const QUERY_STALE_TIME_MS = 30 * 60 * 1000;

/** Signed URL for one image (e.g. an avatar). data is null while unreadable. */
export function useSignedUrl(path: string | null | undefined) {
  const { session } = useAuth();
  return useQuery({
    // Keyed by viewer: another account on this device must not be served a
    // URL this account was allowed to sign (same rule as the profile queries).
    queryKey: ['signed-url', session?.user.id ?? 'anonymous', path],
    queryFn: () => getSignedUrl(path!),
    enabled: path != null,
    staleTime: QUERY_STALE_TIME_MS,
  });
}

/** Batch variant for grids; data maps storage path → URL (or null). */
export function useSignedUrls(paths: string[] | undefined) {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['signed-url', session?.user.id ?? 'anonymous', 'batch', paths],
    queryFn: () => getSignedUrls(paths!),
    enabled: paths != null && paths.length > 0,
    staleTime: QUERY_STALE_TIME_MS,
  });
}
