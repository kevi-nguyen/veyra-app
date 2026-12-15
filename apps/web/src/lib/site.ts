export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
export const APP_NAME = 'Veyra';

export function profilePath(username: string): string {
  return `/${encodeURIComponent(username.toLowerCase())}`;
}

export function capsulePath(username: string, slug: string): string {
  return `${profilePath(username)}/capsules/${encodeURIComponent(slug)}`;
}

export function absoluteUrl(path: string): string {
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

export function publicMediaUrl(storagePath: string | null): string | undefined {
  if (!storagePath) return undefined;
  return absoluteUrl(`/api/media?path=${encodeURIComponent(storagePath)}`);
}
