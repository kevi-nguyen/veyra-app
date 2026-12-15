import { getSignedUrl, getSignedUrls, SIGNED_URL_TTL_SECONDS } from '@/lib/signedUrls';
import { supabase } from '@/lib/supabase';

type SignedItem = { path: string | null; signedUrl: string | null; error: string | null };

const createSignedUrls = jest.fn<Promise<{ data: SignedItem[]; error: null }>, [string[], number]>();

// The module registers a cache-flushing auth listener at import time; grab it
// so tests can reset the module-level cache between cases.
const flushCache = () => {
  const listener = (supabase.auth.onAuthStateChange as jest.Mock).mock.calls[0][0] as (event: string) => void;
  listener('SIGNED_OUT');
};

const signed = (path: string): SignedItem => ({ path, signedUrl: `https://cdn.test/${path}?token=x`, error: null });
const denied = (path: string): SignedItem => ({ path, signedUrl: null, error: 'Object not found' });

beforeEach(() => {
  flushCache();
  createSignedUrls.mockReset();
  (supabase.storage.from as jest.Mock).mockImplementation(() => ({ createSignedUrls }));
});

describe('getSignedUrls', () => {
  it('signs all uncached paths in one batch call', async () => {
    createSignedUrls.mockResolvedValueOnce({ data: [signed('u1/a.jpg'), signed('u1/b.jpg')], error: null });

    const urls = await getSignedUrls(['u1/a.jpg', 'u1/b.jpg']);

    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(createSignedUrls).toHaveBeenCalledWith(['u1/a.jpg', 'u1/b.jpg'], SIGNED_URL_TTL_SECONDS);
    expect(urls.get('u1/a.jpg')).toBe('https://cdn.test/u1/a.jpg?token=x');
    expect(urls.get('u1/b.jpg')).toBe('https://cdn.test/u1/b.jpg?token=x');
  });

  it('serves repeat requests from the cache without a network call', async () => {
    createSignedUrls.mockResolvedValueOnce({ data: [signed('u1/a.jpg')], error: null });

    await getSignedUrls(['u1/a.jpg']);
    const again = await getSignedUrls(['u1/a.jpg']);

    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(again.get('u1/a.jpg')).toBe('https://cdn.test/u1/a.jpg?token=x');
  });

  it('maps per-path denials (RLS, missing object) to null without caching them', async () => {
    createSignedUrls
      .mockResolvedValueOnce({ data: [signed('u1/a.jpg'), denied('u2/private.jpg')], error: null })
      .mockResolvedValueOnce({ data: [denied('u2/private.jpg')], error: null });

    const first = await getSignedUrls(['u1/a.jpg', 'u2/private.jpg']);
    expect(first.get('u1/a.jpg')).toContain('token=x');
    expect(first.get('u2/private.jpg')).toBeNull();

    // The denied path is retried (RLS answers can change); the granted one is cached.
    await getSignedUrls(['u1/a.jpg', 'u2/private.jpg']);
    expect(createSignedUrls).toHaveBeenCalledTimes(2);
    expect(createSignedUrls).toHaveBeenLastCalledWith(['u2/private.jpg'], SIGNED_URL_TTL_SECONDS);
  });

  it('flushes the cache on auth changes so accounts never share URLs', async () => {
    createSignedUrls.mockResolvedValue({ data: [signed('u1/a.jpg')], error: null });

    await getSignedUrls(['u1/a.jpg']);
    flushCache();
    await getSignedUrls(['u1/a.jpg']);

    expect(createSignedUrls).toHaveBeenCalledTimes(2);
  });

  it('re-signs before expiry (5-minute refresh margin)', async () => {
    const t0 = 1_750_000_000_000;
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(t0);
    createSignedUrls.mockResolvedValue({ data: [signed('u1/a.jpg')], error: null });

    await getSignedUrls(['u1/a.jpg']);

    // 54 minutes in: still inside the margin, cache hit.
    nowSpy.mockReturnValue(t0 + 54 * 60 * 1000);
    await getSignedUrls(['u1/a.jpg']);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);

    // 56 minutes in: within 5 minutes of the 1h expiry, so it re-signs.
    nowSpy.mockReturnValue(t0 + 56 * 60 * 1000);
    await getSignedUrls(['u1/a.jpg']);
    expect(createSignedUrls).toHaveBeenCalledTimes(2);

    nowSpy.mockRestore();
  });
});

describe('getSignedUrl', () => {
  it('returns the single URL or null when denied', async () => {
    createSignedUrls.mockResolvedValueOnce({ data: [denied('u2/private.jpg')], error: null });
    await expect(getSignedUrl('u2/private.jpg')).resolves.toBeNull();

    createSignedUrls.mockResolvedValueOnce({ data: [signed('u1/a.jpg')], error: null });
    await expect(getSignedUrl('u1/a.jpg')).resolves.toContain('token=x');
  });
});
