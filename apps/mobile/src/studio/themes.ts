import { STRUCTURAL_THEMES, type StudioThemeKey } from '@veyra/capsule-domain';

import { fonts } from '@/theme/tokens';

export const STUDIO_THEMES = Object.fromEntries(
  Object.entries(STRUCTURAL_THEMES).map(([key, theme]) => [
    key,
    { ...theme, display: key === 'journal' ? fonts.serifMedium : fonts.serif },
  ]),
) as Record<StudioThemeKey, (typeof STRUCTURAL_THEMES)[StudioThemeKey] & { display: string }>;
