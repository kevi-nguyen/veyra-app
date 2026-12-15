import type { StudioDocument } from './document';
import { studioPublicationSchema } from './document';

export type PublicationIssueCode = 'document_invalid' | 'identity_incomplete' | 'provenance_required';

export type PublicationIssue = {
  code: PublicationIssueCode;
  message: string;
  pieceId?: string;
};

export type ProvenanceInput = {
  pieceId: string;
  origin: string;
  sourceUrl?: string | null;
  sourceCreator?: string | null;
  sourcePlatform?: string | null;
  parentAssetId?: string | null;
};

export function publicationIssues(
  document: StudioDocument,
  pieces: readonly ProvenanceInput[],
  hasIdentity = true,
): PublicationIssue[] {
  const issues: PublicationIssue[] = [];
  if (!hasIdentity) issues.push({ code: 'identity_incomplete', message: 'Complete your identity before publishing.' });
  const parsed = studioPublicationSchema.safeParse(document);
  if (!parsed.success) {
    issues.push({
      code: 'document_invalid',
      message: parsed.error.issues[0]?.message ?? 'Capsule is not publishable.',
    });
  }
  for (const piece of pieces) {
    if (
      ['curated', 'remix'].includes(piece.origin) &&
      ![piece.sourceUrl, piece.sourceCreator, piece.sourcePlatform, piece.parentAssetId].some((value) => value?.trim())
    ) {
      issues.push({
        code: 'provenance_required',
        pieceId: piece.pieceId,
        message: 'Add a source before publishing this Piece.',
      });
    }
  }
  return issues;
}
