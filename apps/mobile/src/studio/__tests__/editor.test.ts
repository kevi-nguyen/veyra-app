import type { Piece } from '@/lib/queries/pieces';
import { editorReducer, placedPieceIds, reflow } from '@/studio/editor';
import {
  studioDocumentSchema,
  studioPublicationSchema,
  studioRecoverySchema,
  type StudioDocument,
} from '@/studio/document';

const capsuleId = '00000000-0000-4000-8000-000000000001';
const revisionId = '00000000-0000-4000-8000-000000000002';
const piece = (index: number): Piece => ({
  id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
  kind: 'image',
  status: 'active',
  created_at: '',
  defaultAltText: `Piece ${index}`,
  asset: null,
});
const empty: StudioDocument = {
  capsuleId,
  revisionId,
  title: 'Draft',
  deck: '',
  themeKey: 'monograph',
  coverPieceId: null,
  blocks: [],
};

describe('Studio editor', () => {
  it('bounds selection to ten and chooses the first Piece as hero', () => {
    const doc = Array.from({ length: 11 }, (_, index) => piece(index + 10)).reduce(
      (state, item) => editorReducer(state, { type: 'toggle_piece', piece: item }),
      empty,
    );
    expect(placedPieceIds(doc)).toHaveLength(10);
    expect(doc.coverPieceId).toBe(piece(10).id);
  });

  it('reflows themes structurally while preserving reading order', () => {
    const populated = [piece(20), piece(21), piece(22), piece(23)].reduce(
      (state, item) => editorReducer(state, { type: 'toggle_piece', piece: item }),
      empty,
    );
    const journal = reflow(populated, 'journal');
    const poster = reflow(populated, 'poster');
    expect(journal.blocks.map((block) => block.type)).toEqual(['hero', 'sequence']);
    expect(poster.blocks.map((block) => block.type)).toEqual(['hero', 'sequence', 'sequence']);
    expect(placedPieceIds(journal)).toEqual(placedPieceIds(poster));
  });

  it('preserves focal art direction through reorder and clamps input', () => {
    let doc = [piece(30), piece(31), piece(32)].reduce(
      (state, item) => editorReducer(state, { type: 'toggle_piece', piece: item }),
      empty,
    );
    doc = editorReducer(doc, { type: 'set_focal', pieceId: piece(32).id, x: -2, y: 4 });
    doc = editorReducer(doc, { type: 'move_piece', pieceId: piece(32).id, direction: -1 });
    const focal = doc.blocks.flatMap((block) => block.placements).find((item) => item.pieceId === piece(32).id);
    expect(focal).toMatchObject({ focalX: 0, focalY: 1 });
    expect(placedPieceIds(doc)).toEqual([piece(30).id, piece(32).id, piece(31).id]);
  });

  it('validates the document/server boundary', () => {
    const doc = editorReducer(empty, { type: 'toggle_piece', piece: piece(40) });
    expect(studioDocumentSchema.safeParse(doc).success).toBe(true);
    expect(studioDocumentSchema.safeParse({ ...doc, title: '' }).success).toBe(false);
    // A temporarily invalid title cannot reach the RPC, but the rest of the
    // authored document remains recoverable after an app restart.
    expect(studioRecoverySchema.safeParse({ ...doc, title: '' }).success).toBe(true);
    expect(studioRecoverySchema.safeParse({ ...doc, title: ' '.repeat(121) }).success).toBe(false);
    expect(studioPublicationSchema.safeParse(doc).success).toBe(false);
    const publicDoc = [piece(41), piece(42), piece(43)].reduce(
      (state, item) => editorReducer(state, { type: 'toggle_piece', piece: item }),
      doc,
    );
    expect(studioPublicationSchema.safeParse(publicDoc).success).toBe(true);
  });

  it('keeps crop, captions, block variants, grouping, and palette choices in the document', () => {
    let doc = [piece(50), piece(51), piece(52), piece(53)].reduce(
      (state, item) => editorReducer(state, { type: 'toggle_piece', piece: item }),
      empty,
    );
    doc = editorReducer(doc, { type: 'set_crop_mode', pieceId: piece(52).id, value: 'contain' });
    doc = editorReducer(doc, { type: 'set_caption', pieceId: piece(52).id, value: 'A deliberate pause' });
    const block = doc.blocks.find((item) => item.placements.some((placement) => placement.pieceId === piece(52).id))!;
    doc = editorReducer(doc, { type: 'set_block_variant', blockId: block.id, value: 'inset' });
    doc = editorReducer(doc, { type: 'toggle_piece_group', pieceId: piece(52).id });
    doc = editorReducer(doc, { type: 'set_palette', colors: ['#111111', '#EEEEEE'] });
    const edited = doc.blocks.flatMap((item) => item.placements).find((item) => item.pieceId === piece(52).id);
    expect(edited).toMatchObject({ cropMode: 'contain', caption: 'A deliberate pause' });
    expect(doc.blocks.some((item) => item.type === 'sequence' && item.placements.length === 2)).toBe(true);
    expect(doc.blocks.at(-1)).toMatchObject({ type: 'palette', config: { colors: ['#111111', '#EEEEEE'] } });
    expect(studioDocumentSchema.safeParse(doc).success).toBe(true);
  });

  it('requires authors to supply missing alt text and preserves their edit', () => {
    const undescribed = { ...piece(41), defaultAltText: null };
    let doc = editorReducer(empty, { type: 'toggle_piece', piece: undescribed });
    expect(doc.blocks[0].placements[0].altText).toBe('');

    doc = editorReducer(doc, { type: 'set_alt_text', pieceId: undescribed.id, value: 'Sunlight across a tiled room' });
    expect(doc.blocks[0].placements[0].altText).toBe('Sunlight across a tiled room');
  });
});
