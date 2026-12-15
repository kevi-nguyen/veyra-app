import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

import { clearDraftRecovery, storeDraftRecovery, type DraftDocument } from '@/lib/queries/compositions';
import { studioDocumentSchema, studioRecoverySchema, type StudioDocument } from '@/studio/document';
import { editorReducer, type EditorAction } from '@/studio/editor';

export type DraftSaveState = 'saved' | 'saving' | 'unsaved' | 'error';

export type DraftPersistence = {
  save(document: StudioDocument): Promise<unknown>;
  storeRecovery(document: StudioDocument): Promise<void>;
  clearRecovery(capsuleId: string): Promise<void>;
};

const defaultRecoveryPersistence = {
  storeRecovery: storeDraftRecovery,
  clearRecovery: clearDraftRecovery,
};

export function documentFingerprint(document: StudioDocument): string {
  return JSON.stringify(studioRecoverySchema.parse(document));
}

export function canHydrateDraft(current: StudioDocument, incoming: StudioDocument, dirty: boolean): boolean {
  return (
    current.revisionId !== incoming.revisionId ||
    (!dirty && documentFingerprint(current) !== documentFingerprint(incoming))
  );
}

export function useDraftEditorController({
  initial,
  save,
  recovery = defaultRecoveryPersistence,
  debounceMs = 650,
}: {
  initial: DraftDocument;
  save(document: StudioDocument): Promise<unknown>;
  recovery?: Pick<DraftPersistence, 'storeRecovery' | 'clearRecovery'>;
  debounceMs?: number;
}) {
  const [doc, rawDispatch] = useReducer(editorReducer, initial);
  const [saveState, setSaveState] = useState<DraftSaveState>('saved');
  const dirty = useRef(false);
  const hydrated = useRef(false);
  const suppressPersistence = useRef(false);
  const latestDoc = useRef<StudioDocument>(doc);
  const pendingSave = useRef<StudioDocument | null>(null);
  const queuePromise = useRef<Promise<boolean> | null>(null);
  const mounted = useRef(true);
  const saveRef = useRef(save);

  useEffect(() => {
    latestDoc.current = doc;
  }, [doc]);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const drain = useCallback(async (): Promise<void> => {
    while (pendingSave.current || queuePromise.current) {
      if (!queuePromise.current) {
        const run = async (): Promise<boolean> => {
          while (pendingSave.current) {
            const savingDoc = pendingSave.current;
            const savingFingerprint = documentFingerprint(savingDoc);
            pendingSave.current = null;
            if (mounted.current) setSaveState('saving');
            try {
              await saveRef.current(savingDoc);
            } catch {
              pendingSave.current ??= savingDoc;
              if (mounted.current) setSaveState('error');
              return false;
            }
            const currentIsSaved = documentFingerprint(latestDoc.current) === savingFingerprint;
            if (!pendingSave.current && currentIsSaved) {
              await recovery.clearRecovery(savingDoc.capsuleId);
              dirty.current = false;
              if (mounted.current) setSaveState('saved');
            }
          }
          return true;
        };
        queuePromise.current = run();
      }

      const active = queuePromise.current;
      const succeeded = await active;
      if (queuePromise.current === active) queuePromise.current = null;
      if (!succeeded) return;
    }
  }, [recovery]);

  useEffect(() => {
    if (canHydrateDraft(latestDoc.current, initial, dirty.current)) {
      suppressPersistence.current = true;
      pendingSave.current = null;
      dirty.current = false;
      rawDispatch({ type: 'hydrate', value: initial });
      setSaveState('saved');
    }
  }, [initial]);

  useEffect(() => {
    if (!hydrated.current) {
      hydrated.current = true;
      return;
    }
    if (suppressPersistence.current) {
      suppressPersistence.current = false;
      return;
    }
    dirty.current = true;
    setSaveState('unsaved');
    void recovery.storeRecovery(doc);
    if (!studioDocumentSchema.safeParse(doc).success) {
      pendingSave.current = null;
      return;
    }
    const timer = setTimeout(() => {
      pendingSave.current = doc;
      void drain();
    }, debounceMs);
    return () => clearTimeout(timer);
  }, [debounceMs, doc, drain, recovery]);

  const dispatch = useCallback((action: EditorAction) => rawDispatch(action), []);
  const retry = useCallback(() => {
    if (!studioDocumentSchema.safeParse(latestDoc.current).success) return;
    pendingSave.current = latestDoc.current;
    void drain();
  }, [drain]);
  const flush = useCallback(
    async (document: StudioDocument = latestDoc.current) => {
      const valid = studioDocumentSchema.parse(document);
      pendingSave.current = valid;
      await drain();
      if (pendingSave.current || documentFingerprint(latestDoc.current) !== documentFingerprint(valid)) {
        throw new Error('The exact current draft has not been saved.');
      }
    },
    [drain],
  );

  return { doc, dispatch, saveState, retry, flush, isDirty: () => dirty.current };
}
