/** PostgREST to-one embeds may be objects, arrays, or missing. */
import { normalizePiece } from '@/lib/queries/pieces';

const asset = {
  id: 'asset-1',
  user_id: 'user-1',
  storage_path: 'user-1/a.jpg',
  origin_type: 'original',
};

const base = { id: 'piece-1', kind: 'image', status: 'active', created_at: '2026-07-12T00:00:00Z' };

describe('normalizePiece', () => {
  it('reads an object-shaped embed', () => {
    const piece = normalizePiece({
      ...base,
      image_pieces: { default_alt_text: 'a chair', visual_assets: asset },
    } as never);
    expect(piece.asset?.id).toBe('asset-1');
    expect(piece.defaultAltText).toBe('a chair');
  });

  it('reads a single-element-array embed', () => {
    const piece = normalizePiece({
      ...base,
      image_pieces: [{ default_alt_text: null, visual_assets: [asset] }],
    } as never);
    expect(piece.asset?.id).toBe('asset-1');
    expect(piece.defaultAltText).toBeNull();
  });

  it('tolerates a missing binding or asset', () => {
    expect(normalizePiece({ ...base, image_pieces: null } as never).asset).toBeNull();
    expect(
      normalizePiece({ ...base, image_pieces: { default_alt_text: null, visual_assets: null } } as never).asset,
    ).toBeNull();
    expect(normalizePiece({ ...base, image_pieces: [] } as never).asset).toBeNull();
  });

  it('carries identity fields through', () => {
    const piece = normalizePiece({ ...base, image_pieces: { visual_assets: asset } } as never);
    expect(piece).toMatchObject({ id: 'piece-1', kind: 'image', status: 'active' });
  });
});
