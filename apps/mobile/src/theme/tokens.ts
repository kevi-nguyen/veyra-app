/**
 * Veyra design tokens — single source of truth for the app shell.
 * The app shell stays calm and neutral; user profiles carry personality
 * through the theme palettes below.
 */

export const color = {
  /** Canvas — the warm paper the archive is printed on. */
  background: '#F8F5EF',
  surface: '#FFFDF9',
  surfaceMuted: '#EFE9E0',
  /** Ink. */
  textPrimary: '#211E1A',
  textSecondary: '#756D64',
  /** Quiet text — captions, metadata. */
  textMuted: '#A69D92',
  /** Hairline. */
  border: '#E8E1D8',
  /** Espresso. */
  accent: '#715844',
  /** Deep espresso — pressed accent, selected fills. */
  accentDark: '#49382D',
  accentSoft: '#D8C7B8',
  success: '#5E7D61',
  warning: '#B9833F',
  error: '#B94A48',
  /** Pressed state for destructive actions (a darker error). */
  errorDark: '#9A3B39',
  black: '#000000',
  white: '#FFFFFF',
  /** Scrim behind modals/sheets — ink at 40% (rgb 33,30,26). */
  overlay: 'rgba(33, 30, 26, 0.4)',
} as const;

/** Profile theme palettes (§8.3.1). Used for profile styling, not the app shell. */
export const profilePalettes = {
  warmNeutral: {
    label: 'Warm Neutral',
    colors: ['#FAF7F2', '#8A6F5A', '#3A2D25'],
  },
  oliveArchive: {
    label: 'Olive Archive',
    colors: ['#7F846B', '#E8DDC8', '#2B2927'],
  },
  dustBlue: {
    label: 'Dust Blue',
    colors: ['#7B8FA1', '#F5F1E8', '#3F4A52'],
  },
  roseClay: {
    label: 'Rose Clay',
    colors: ['#B98B82', '#FFF3EA', '#6E5748'],
  },
  monoEditorial: {
    label: 'Mono Editorial',
    colors: ['#111111', '#FFFFFF', '#B8B8B8'],
  },
  stadiumGreen: {
    label: 'Stadium Green',
    colors: ['#234235', '#F4E9D6', '#B99A54'],
  },
  retroTravel: {
    label: 'Retro Travel',
    colors: ['#27344A', '#C8A77A', '#7D2F2F'],
  },
  softChrome: {
    label: 'Soft Chrome',
    colors: ['#C9C9C4', '#F6F3EE', '#333333'],
  },
} as const;

export type ProfilePaletteKey = keyof typeof profilePalettes;

export const space = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
} as const;

/** Default screen padding (§8.3.3). */
export const screenPadding = space[4];

export const radius = {
  sm: 8,
  md: 14,
  lg: 20,
  xl: 28,
  full: 999,
} as const;

/**
 * Font families (§8.3.2). System sans carries all UI/body text for
 * readability; Fraunces (a soft, optically-sized serif) is reserved for large
 * editorial headlines and featured titles only — restraint is the point.
 * Loaded in the root layout via @expo-google-fonts/fraunces.
 */
export const fonts = {
  serif: 'Fraunces_600SemiBold',
  serifMedium: 'Fraunces_500Medium',
} as const;

/**
 * Typography (§8.3.2). Editorial serif for display/headline roles; system
 * sans everywhere else. `eyebrow` is the uppercase micro-label above headers
 * and on object-type badges.
 */
export const type = {
  display: { fontFamily: fonts.serif, fontSize: 32, lineHeight: 38, letterSpacing: -0.5 },
  h1: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, letterSpacing: -0.4 },
  h2: { fontFamily: fonts.serif, fontSize: 22, lineHeight: 28, letterSpacing: -0.2 },
  /** Small section/sheet headers stay sans for legibility at UI scale. */
  h3: { fontSize: 18, fontWeight: '600', lineHeight: 24 },
  /** Serif title for featured cards — editorial contrast where it earns it. */
  serifTitle: { fontFamily: fonts.serif, fontSize: 21, lineHeight: 26, letterSpacing: -0.2 },
  body: { fontSize: 16, fontWeight: '400', lineHeight: 22 },
  bodySmall: { fontSize: 14, fontWeight: '400', lineHeight: 20 },
  caption: { fontSize: 12, fontWeight: '400', lineHeight: 16 },
  button: { fontSize: 15, fontWeight: '600', lineHeight: 20 },
  eyebrow: { fontSize: 11, fontWeight: '700', lineHeight: 14, letterSpacing: 1.4, textTransform: 'uppercase' },
} as const;

/** Shadows (§8.3.5). Subtle only — `none` is the default for most UI. */
export const shadow = {
  none: {},
  card: { boxShadow: '0 2px 8px rgba(0, 0, 0, 0.05)' },
  sheet: { boxShadow: '0 -4px 16px rgba(0, 0, 0, 0.08)' },
} as const;
