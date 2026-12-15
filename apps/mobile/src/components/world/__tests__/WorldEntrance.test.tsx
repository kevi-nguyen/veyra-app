import { fireEvent, render, screen } from '@testing-library/react-native';

import { WorldEntrance, WorldSearchRow } from '@/components/world/WorldEntrance';
import type { WorldEntrance as WorldEntranceData, WorldSearchResult } from '@/lib/queries/worldDiscovery';

const entrance: WorldEntranceData = {
  worldId: '00000000-0000-4000-8000-000000000001',
  username: 'mara',
  displayName: 'Mara',
  worldTitle: 'Soft Machinery',
  manifesto: 'Chrome, wool, and winter light.',
  avatarPath: null,
  capsuleId: '00000000-0000-4000-8000-000000000002',
  capsuleSlug: 'after-the-last-train',
  capsuleTitle: 'After the last train',
  themeKey: 'poster',
  coverStoragePath: 'mara/cover.jpg',
  publishedAt: '2026-07-12T12:00:00Z',
  reason: 'A recently opened World',
  rankPosition: 0,
};

describe('WorldEntrance', () => {
  it('presents a contextual World entrance without popularity counts', () => {
    const onPress = jest.fn();
    render(<WorldEntrance entrance={entrance} imageUrl="https://image.test/cover" onPress={onPress} />);

    expect(screen.getByText('Soft Machinery')).toBeOnTheScreen();
    expect(screen.getByText('Opening: After the last train')).toBeOnTheScreen();
    expect(screen.getByText('A recently opened World')).toBeOnTheScreen();
    expect(screen.queryByText(/likes|followers|appreciations/i)).toBeNull();

    fireEvent.press(screen.getByRole('link', { name: 'Enter Soft Machinery by @mara' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('labels a Capsule search result as a direct Capsule entrance', () => {
    const result: WorldSearchResult = {
      resultType: 'capsule',
      worldId: entrance.worldId,
      username: entrance.username,
      displayName: entrance.displayName,
      worldTitle: entrance.worldTitle,
      manifesto: entrance.manifesto,
      avatarPath: null,
      capsuleId: entrance.capsuleId,
      capsuleSlug: entrance.capsuleSlug,
      capsuleTitle: entrance.capsuleTitle,
    };
    const onPress = jest.fn();
    render(<WorldSearchRow result={result} onPress={onPress} />);

    fireEvent.press(screen.getByRole('link', { name: 'Open After the last train by @mara' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Soft Machinery · @mara')).toBeOnTheScreen();
  });
});
