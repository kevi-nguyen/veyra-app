import { Image } from 'expo-image';
import { render, screen } from '@testing-library/react-native';

import { CapsuleRenderer } from '@/components/studio/CapsuleRenderer';
import type { Piece } from '@/lib/queries/pieces';
import type { StudioDocument } from '@/studio/document';

const piece = {
  id: '00000000-0000-4000-8000-000000000101',
  kind: 'image',
  status: 'active',
  created_at: '2026-07-12T00:00:00Z',
  defaultAltText: 'A red chair',
  asset: {
    id: '00000000-0000-4000-8000-000000000201',
    user_id: '00000000-0000-4000-8000-000000000301',
    storage_path: 'owner/chair.jpg',
    width: 1200,
    height: 1600,
    origin_type: 'original',
    verification_level: 'self_labeled',
    source_url: null,
    source_creator_name: null,
    source_platform: null,
    created_at: '2026-07-12T00:00:00Z',
  },
} satisfies Piece;

const doc: StudioDocument = {
  capsuleId: '00000000-0000-4000-8000-000000000401',
  revisionId: '00000000-0000-4000-8000-000000000501',
  title: 'Red room',
  deck: 'A study in one object.',
  themeKey: 'monograph',
  coverPieceId: piece.id,
  blocks: [
    {
      id: 'hero',
      type: 'hero',
      variant: 'quiet',
      config: {},
      placements: [{ pieceId: piece.id, focalX: 0.25, focalY: 0.75, cropMode: 'cover', altText: 'A red chair' }],
    },
  ],
};

describe('production CapsuleRenderer', () => {
  it('uses the persisted focal crop and exposes provenance in public mode', () => {
    const view = render(
      <CapsuleRenderer
        doc={doc}
        pieces={[piece]}
        urls={new Map([['owner/chair.jpg', 'https://image.test']])}
        mode="public"
      />,
    );
    expect(screen.getByText('Red room')).toBeOnTheScreen();
    expect(screen.getByText('SOURCES')).toBeOnTheScreen();
    expect(screen.getByText('Original · self-labeled')).toBeOnTheScreen();
    expect(view.UNSAFE_getByType(Image).props.contentPosition).toEqual({ left: '25%', top: '75%' });
  });

  it('keeps the colophon out of private preview chrome', () => {
    render(<CapsuleRenderer doc={doc} pieces={[piece]} urls={new Map()} />);
    expect(screen.getByText('PRIVATE PREVIEW')).toBeOnTheScreen();
    expect(screen.queryByText('SOURCES')).toBeNull();
  });
});
