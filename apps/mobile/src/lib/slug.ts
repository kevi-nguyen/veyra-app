/**
 * URL-safe slug from a title, matching the DB check `^[a-z0-9-]+$` shared by
 * Capsules. Callers append a random suffix on per-user
 * collisions.
 */
export function slugify(title: string, fallback: string): string {
  const base = title
    .toLowerCase()
    .normalize('NFKD')
    // Strip diacritics so "café" → "cafe".
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return base || fallback;
}
