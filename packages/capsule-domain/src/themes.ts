import type { StudioThemeKey } from './grammar';

export type StructuralTheme = {
  label: string;
  blurb: string;
  background: string;
  text: string;
  muted: string;
  accent: string;
  displayRole: 'editorial' | 'modern';
  bodyRole: 'system' | 'serif';
  gap: number;
  gutter: number;
  heroAspect: number;
  spreadAspect: number;
  radius: number;
};

export const STRUCTURAL_THEMES: Record<StudioThemeKey, StructuralTheme> = {
  monograph: {
    label: 'Monograph',
    blurb: 'Quiet, spacious, photography-led.',
    background: '#F6F2EB',
    text: '#211E1A',
    muted: '#8B8177',
    accent: '#715844',
    displayRole: 'editorial',
    bodyRole: 'system',
    gap: 52,
    gutter: 20,
    heroAspect: 0.78,
    spreadAspect: 1.15,
    radius: 4,
  },
  journal: {
    label: 'Journal',
    blurb: 'Dense sequences and tactile notes.',
    background: '#EFE9DE',
    text: '#2A2620',
    muted: '#7C7264',
    accent: '#5E7D61',
    displayRole: 'editorial',
    bodyRole: 'serif',
    gap: 26,
    gutter: 16,
    heroAspect: 1.3,
    spreadAspect: 1,
    radius: 2,
  },
  poster: {
    label: 'Poster',
    blurb: 'Big type, hard crops, sharp transitions.',
    background: '#181513',
    text: '#F7F1E6',
    muted: '#B7A992',
    accent: '#D98A3D',
    displayRole: 'editorial',
    bodyRole: 'system',
    gap: 0,
    gutter: 0,
    heroAspect: 1.25,
    spreadAspect: 1.4,
    radius: 0,
  },
};
