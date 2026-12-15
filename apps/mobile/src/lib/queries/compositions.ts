import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseCapsuleDocumentRow } from '@veyra/capsule-domain';

import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { DraftRecoveryEnvelope, StudioDocument } from '@/studio/document';
import { draftRecoveryEnvelopeSchema, studioDocumentSchema, studioRecoverySchema } from '@/studio/document';

export type DraftDocument = StudioDocument & { isPublished: boolean; slug: string };
type DraftSummary = {
  id: string;
  slug: string;
  title: string;
  updatedAt: string;
  pieceCount: number;
  isPublished: boolean;
};
const RECOVERY_PREFIX = 'veyra:studio:draft:';

export function draftRecoveryKey(capsuleId: string) {
  return `${RECOVERY_PREFIX}${capsuleId}`;
}

export async function storeDraftRecovery(doc: StudioDocument): Promise<void> {
  const envelope: DraftRecoveryEnvelope = {
    schemaVersion: 1,
    capsuleId: doc.capsuleId,
    revisionId: doc.revisionId,
    writtenAt: new Date().toISOString(),
    document: studioRecoverySchema.parse(doc),
  };
  await AsyncStorage.setItem(draftRecoveryKey(doc.capsuleId), JSON.stringify(envelope));
}

export async function clearDraftRecovery(capsuleId: string): Promise<void> {
  await AsyncStorage.removeItem(draftRecoveryKey(capsuleId));
}

export async function readDraftRecovery(capsuleId: string): Promise<DraftRecoveryEnvelope | null> {
  const value = await AsyncStorage.getItem(draftRecoveryKey(capsuleId));
  if (!value) return null;
  try {
    const raw: unknown = JSON.parse(value);
    const envelope = draftRecoveryEnvelopeSchema.safeParse(raw);
    if (envelope.success && envelope.data.capsuleId === capsuleId) return envelope.data;
  } catch {
    await clearDraftRecovery(capsuleId);
    return null;
  }
  await clearDraftRecovery(capsuleId);
  return null;
}

export function resolveDraftRecovery(server: DraftDocument, recovery: DraftRecoveryEnvelope | null): DraftDocument {
  if (!recovery || recovery.capsuleId !== server.capsuleId || recovery.revisionId !== server.revisionId) return server;
  return { ...recovery.document, slug: server.slug, isPublished: server.isPublished };
}

const DRAFT_SELECT = `id, slug, current_draft_revision_id, current_published_revision_id, capsule_revisions!capsules_current_draft_fkey ( id, title, deck, theme_key, cover_piece_id, updated_at, capsule_blocks ( id, block_type, position, variant, config, capsule_block_pieces ( piece_id, position, crop_mode, focal_x, focal_y, caption, alt_text ) ) )`;

function normalizeDraft(row: unknown): DraftDocument {
  const parsed = parseCapsuleDocumentRow(row);
  return { ...parsed.document, slug: parsed.slug, isPublished: parsed.isPublished };
}

export async function fetchDraft(capsuleId: string): Promise<DraftDocument> {
  const { data, error } = await supabase.from('capsules').select(DRAFT_SELECT).eq('id', capsuleId).single();
  if (error) throw error;
  return normalizeDraft(data);
}

export async function fetchDrafts(userId: string): Promise<DraftSummary[]> {
  const { data, error } = await supabase
    .from('capsules')
    .select(DRAFT_SELECT)
    .eq('user_id', userId)
    .eq('status', 'active')
    .not('current_draft_revision_id', 'is', null)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => {
    const parsed = parseCapsuleDocumentRow(row);
    const doc: DraftDocument = { ...parsed.document, slug: parsed.slug, isPublished: parsed.isPublished };
    return {
      id: doc.capsuleId,
      slug: row.slug,
      title: doc.title,
      updatedAt: parsed.updatedAt,
      pieceCount: doc.blocks.flatMap((b) => b.placements).length,
      isPublished: doc.isPublished,
    };
  });
}

export function useDraft(capsuleId: string | undefined) {
  return useQuery({
    queryKey: ['studio', 'draft', capsuleId],
    queryFn: () => fetchDraft(capsuleId!),
    enabled: !!capsuleId,
  });
}

export function useDraftRecovery(capsuleId: string | undefined) {
  return useQuery({
    queryKey: ['studio', 'draft-recovery', capsuleId],
    queryFn: () => readDraftRecovery(capsuleId!),
    enabled: !!capsuleId,
    staleTime: Infinity,
  });
}

export function useDrafts() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({ queryKey: ['studio', 'drafts', userId], queryFn: () => fetchDrafts(userId!), enabled: !!userId });
}

export function useSaveDraft() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (doc: StudioDocument) => {
      const valid = studioDocumentSchema.parse(doc);
      const { data, error } = await supabase.rpc('save_capsule_draft', {
        p_capsule_id: valid.capsuleId,
        p_title: valid.title,
        p_deck: valid.deck || null,
        p_theme_key: valid.themeKey,
        p_cover_piece_id: valid.coverPieceId,
        p_blocks: valid.blocks.map(({ type, variant, config, placements }) => ({ type, variant, config, placements })),
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (_savedAt, doc) => {
      client.setQueryData<DraftDocument>(['studio', 'draft', doc.capsuleId], (current) =>
        current ? { ...current, ...doc } : current,
      );
      client.invalidateQueries({ queryKey: ['studio', 'drafts'] });
    },
  });
}

export function usePublishCapsule() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (capsuleId: string) => {
      const { data, error } = await supabase.rpc('publish_capsule', { p_capsule_id: capsuleId });
      if (error) throw error;
      return data;
    },
    onSuccess: (_result, capsuleId) => {
      client.invalidateQueries({ queryKey: ['studio', 'draft', capsuleId] });
      client.invalidateQueries({ queryKey: ['studio', 'drafts'] });
      client.invalidateQueries({ queryKey: ['world'] });
    },
  });
}

export function useUnpublishCapsule() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (capsuleId: string) => {
      const { error } = await supabase.rpc('unpublish_capsule', { p_capsule_id: capsuleId });
      if (error) throw error;
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['studio'] });
      client.invalidateQueries({ queryKey: ['world'] });
    },
  });
}
