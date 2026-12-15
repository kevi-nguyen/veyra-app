import { slugify } from '@/lib/slug';

// Must match the Capsule slug DB check `^[a-z0-9-]+$`.
const DB_SLUG_PATTERN = /^[a-z0-9-]+$/;

describe('slugify', () => {
  it('lowercases and hyphenates words', () => {
    expect(slugify('Lisbon Away Day', 'capsule')).toBe('lisbon-away-day');
  });

  it('strips diacritics and collapses punctuation runs', () => {
    expect(slugify('Café — Sunday!! Mood', 'capsule')).toBe('cafe-sunday-mood');
  });

  it('trims leading/trailing separators', () => {
    expect(slugify('  ~Beige Hotel Weekend~  ', 'capsule')).toBe('beige-hotel-weekend');
  });

  it('falls back when nothing sluggable remains', () => {
    expect(slugify('☕☕☕', 'capsule')).toBe('capsule');
    expect(slugify('', 'board')).toBe('board');
  });

  it('caps at 60 characters without a trailing hyphen', () => {
    const slug = slugify(`${'word '.repeat(20)}end`, 'capsule');
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith('-')).toBe(false);
  });

  it('always satisfies the DB slug constraint', () => {
    for (const title of ['Lisbon Away Day', 'Café ☕', '   ', 'ÅÖÜ', '123', 'a—b–c']) {
      expect(slugify(title, 'fallback')).toMatch(DB_SLUG_PATTERN);
    }
  });
});
