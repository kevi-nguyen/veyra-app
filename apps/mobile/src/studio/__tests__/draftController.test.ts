import { act, renderHook, waitFor } from '@testing-library/react-native';

import { canHydrateDraft, documentFingerprint, useDraftEditorController } from '@/studio/useDraftEditorController';
import type { StudioDocument } from '@/studio/document';

const document: StudioDocument = {
  capsuleId: '10000000-0000-4000-8000-000000000001',
  revisionId: '20000000-0000-4000-8000-000000000001',
  title: 'Server',
  deck: '',
  themeKey: 'monograph',
  coverPieceId: null,
  blocks: [],
};

describe('draft controller reconciliation', () => {
  it('hydrates a newer eligible recovery while clean', () => {
    expect(canHydrateDraft(document, { ...document, title: 'Recovered' }, false)).toBe(true);
  });

  it('never overwrites dirty edits on the same revision', () => {
    expect(canHydrateDraft({ ...document, title: 'Typing' }, { ...document, title: 'Cached' }, true)).toBe(false);
  });

  it('forks when the server revision changes', () => {
    expect(canHydrateDraft(document, { ...document, revisionId: '20000000-0000-4000-8000-000000000002' }, true)).toBe(
      true,
    );
  });

  it('fingerprints exact content rather than object identity', () => {
    expect(documentFingerprint(document)).toBe(documentFingerprint({ ...document }));
  });

  it('ignores draft query metadata when comparing saved document content', () => {
    expect(documentFingerprint(document)).toBe(
      documentFingerprint({ ...document, slug: 'server', isPublished: false } as StudioDocument),
    );
  });

  it('drains a final publish save queued while autosave is finishing', async () => {
    let releaseFirstSave!: () => void;
    let releaseFirstClear!: () => void;
    const firstSave = new Promise<void>((resolve) => {
      releaseFirstSave = resolve;
    });
    const firstClear = new Promise<void>((resolve) => {
      releaseFirstClear = resolve;
    });
    const save = jest
      .fn()
      .mockImplementationOnce(() => firstSave)
      .mockResolvedValue(undefined);
    const recovery = {
      storeRecovery: jest.fn().mockResolvedValue(undefined),
      clearRecovery: jest
        .fn()
        .mockImplementationOnce(() => firstClear)
        .mockResolvedValue(undefined),
    };
    const initial = { ...document, slug: 'server', isPublished: false };
    const { result } = renderHook(() =>
      useDraftEditorController({
        initial,
        save,
        recovery,
        debounceMs: 0,
      }),
    );

    act(() => result.current.dispatch({ type: 'set_title', value: 'Ready to publish' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));

    await act(async () => {
      releaseFirstSave();
      await Promise.resolve();
    });
    await waitFor(() => expect(recovery.clearRecovery).toHaveBeenCalledTimes(1));

    let flush!: Promise<void>;
    act(() => {
      flush = result.current.flush(result.current.doc);
    });
    await act(async () => {
      releaseFirstClear();
      await flush;
    });

    expect(save).toHaveBeenCalledTimes(2);
    expect(result.current.saveState).toBe('saved');
  });
});
