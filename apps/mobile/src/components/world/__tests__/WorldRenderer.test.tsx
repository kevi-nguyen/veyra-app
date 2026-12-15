import { render, screen } from '@testing-library/react-native';

import { WorldRenderer } from '@/components/world/WorldRenderer';
import type { PublicWorld } from '@/lib/queries/worlds';

describe('WorldRenderer', () => {
  it('falls back safely when persisted World theme data is outside the grammar', () => {
    const world: PublicWorld = {
      id: '40000000-0000-4000-8000-000000000001',
      username: 'creator',
      displayName: 'Creator',
      avatarPath: null,
      worldTitle: 'World',
      manifesto: null,
      themeKey: 'unsupported' as unknown as PublicWorld['themeKey'],
      backgroundColor: null,
      textColor: null,
      accentColor: null,
      displayTypeKey: 'editorial',
      bodyTypeKey: 'system',
      transitionStyle: 'fade',
      openingCapsuleId: null,
      coverPiece: null,
      capsules: [],
    };

    render(<WorldRenderer world={world} urls={new Map()} />);

    expect(screen.getByRole('header', { name: 'World' })).toBeOnTheScreen();
  });
});
