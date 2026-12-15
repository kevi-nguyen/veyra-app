import { track } from '@/lib/analytics';
import { supabase } from '@/lib/supabase';

export type ReportTargetType = 'user' | 'capsule' | 'piece';

export type ReportReason = {
  /** Stored in reports.reason; stable snake_case codes for triage queries. */
  code: string;
  label: string;
};

/** §7.13 report reasons. "Stolen content" doubles as the §7.12A reason. */
const CONTENT_REASONS: ReportReason[] = [
  { code: 'spam', label: 'Spam' },
  { code: 'harassment', label: 'Harassment' },
  { code: 'hate_or_abuse', label: 'Hate or abuse' },
  { code: 'explicit_content', label: 'Explicit content' },
  { code: 'stolen_content', label: 'Stolen content' },
  { code: 'low_quality_spam', label: 'Low-quality repost spam' },
  { code: 'self_harm_concern', label: 'Self-harm concern' },
];

/** §7.12A provenance reasons — content targets only, not profiles. */
const PROVENANCE_REASONS: ReportReason[] = [
  { code: 'mislabelled_original', label: 'Mislabelled as original' },
  { code: 'missing_credit', label: 'Missing credit' },
  { code: 'unlabeled_ai', label: 'AI-generated but not labeled' },
  { code: 'misleading_attribution', label: 'Misleading attribution' },
];

export const OTHER_REASON_CODE = 'other';

const OTHER_REASON: ReportReason = { code: OTHER_REASON_CODE, label: 'Other' };

export function reportReasonsFor(targetType: ReportTargetType): ReportReason[] {
  return targetType === 'user'
    ? [...CONTENT_REASONS, OTHER_REASON]
    : [...CONTENT_REASONS, ...PROVENANCE_REASONS, OTHER_REASON];
}

export async function submitReport(input: {
  reporterId: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: string;
  details: string | null;
}): Promise<void> {
  const { error } = await supabase.from('reports').insert({
    reporter_id: input.reporterId,
    target_type: input.targetType,
    target_id: input.targetId,
    reason: input.reason,
    details: input.details,
  });
  if (error) throw error;
  track('report_submitted', { target_type: input.targetType, reason: input.reason });
}
