export const STUDIO_THEME_KEYS = ['monograph', 'journal', 'poster'] as const;
export type StudioThemeKey = (typeof STUDIO_THEME_KEYS)[number];

export function isStudioThemeKey(value: unknown): value is StudioThemeKey {
  return typeof value === 'string' && (STUDIO_THEME_KEYS as readonly string[]).includes(value);
}

export function normalizeStudioThemeKey(value: unknown): StudioThemeKey {
  return isStudioThemeKey(value) ? value : 'monograph';
}

export const CROP_MODES = ['cover', 'contain'] as const;
export type CropMode = (typeof CROP_MODES)[number];

export const MIN_PIECES_TO_PUBLISH = 4;
export const MAX_PIECES_PER_CAPSULE = 10;
export const MAX_BLOCKS_PER_CAPSULE = 14;

export const BLOCK_VARIANTS = {
  hero: ['quiet', 'inset', 'type-over-image'],
  spread: ['full', 'inset', 'bleed'],
  sequence: ['stack', 'pair', 'triptych'],
  text: ['note', 'lede'],
  palette: ['swatches', 'band'],
} as const;

export type StudioBlockType = keyof typeof BLOCK_VARIANTS;

export const PLACEMENT_CARDINALITY: Record<StudioBlockType, readonly [number, number]> = {
  hero: [1, 1],
  spread: [1, 1],
  sequence: [1, 3],
  text: [0, 0],
  palette: [0, 0],
};
