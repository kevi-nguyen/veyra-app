/**
 * Canonical provenance copy. Labels describe recorded evidence and never imply
 * verification that does not exist.
 */
import type { Database } from '@/lib/database.types';

export type OriginType = Database['public']['Enums']['origin_type'];
export type VerificationLevel = Database['public']['Enums']['verification_level'];

/** §7.12A upload source question, verbatim. */
export const ORIGIN_QUESTION = 'How was this visual made?';

export type OriginOption = {
  value: OriginType;
  /** §7.12A answer strings, verbatim. */
  title: string;
  /** Plain-language explanation (§8.5.14C: explain labels in simple language). */
  description: string;
};

export const ORIGIN_OPTIONS: readonly OriginOption[] = [
  {
    value: 'original',
    title: 'I made / shot this myself',
    description: 'You photographed, designed, or otherwise created this visual.',
  },
  {
    value: 'curated',
    title: 'I found it elsewhere',
    description: 'Saved from another place as inspiration. Add the source if you know it.',
  },
  {
    value: 'remix',
    title: 'I remixed someone else’s content',
    description: 'You made this based on someone else’s work. Credit them if you can.',
  },
  {
    value: 'ai_generated',
    title: 'I generated it with AI',
    description: 'Made partly or fully with an AI tool.',
  },
  {
    value: 'unknown',
    title: 'I’m not sure',
    description: 'The source is unclear. It will be labeled “Unknown origin”.',
  },
];

/** Short origin word for compact badges and mix summaries. */
export const ORIGIN_SHORT_LABEL: Record<OriginType, string> = {
  original: 'Original',
  curated: 'Curated',
  remix: 'Remix',
  ai_generated: 'AI',
  unknown: 'Unknown',
};

const VERIFICATION_QUALIFIER: Record<VerificationLevel, string> = {
  self_labeled: 'self-labeled',
  metadata_present: 'metadata present',
  captured_in_app: 'captured in app',
  credential_verified: 'credential verified',
  admin_verified: 'admin verified',
};

/** The provenance columns a full label is derived from. */
export type ProvenanceFields = {
  origin_type: OriginType;
  verification_level?: VerificationLevel | null;
  source_url?: string | null;
  source_creator_name?: string | null;
  source_platform?: string | null;
  parent_asset_id?: string | null;
};

function hasSource(fields: ProvenanceFields): boolean {
  return Boolean(fields.source_url || fields.source_creator_name || fields.source_platform);
}

function hasCredit(fields: ProvenanceFields): boolean {
  return hasSource(fields) || Boolean(fields.parent_asset_id);
}

/**
 * The careful display label for a visual asset (CLAUDE.md label list), e.g.
 * "Original · self-labeled", "Curated · source added", "Unknown origin".
 */
export function provenanceLabel(fields: ProvenanceFields): string {
  const qualifier = VERIFICATION_QUALIFIER[fields.verification_level ?? 'self_labeled'];
  switch (fields.origin_type) {
    case 'original':
      return `Original · ${qualifier}`;
    case 'curated':
      return hasSource(fields) ? 'Curated · source added' : 'Curated · source unknown';
    case 'remix':
      return hasCredit(fields) ? 'Remix · credited' : `Remix · ${qualifier}`;
    case 'ai_generated':
      return `AI-generated · ${qualifier}`;
    case 'unknown':
      return 'Unknown origin';
  }
}

/** Display order for mix summaries — most intentional origins first. */
const MIX_ORDER: readonly OriginType[] = ['original', 'curated', 'remix', 'ai_generated', 'unknown'];

const MIX_WORD: Record<OriginType, string> = {
  original: 'original',
  curated: 'curated',
  remix: 'remix',
  ai_generated: 'AI',
  unknown: 'unknown',
};

/**
 * Aggregate origin-mix summary for a composed Capsule, e.g.
 * "4 original · 7 curated · 1 AI". Returns null when there is nothing to
 * summarize.
 */
export function originMixSummary(originTypes: readonly OriginType[]): string | null {
  if (originTypes.length === 0) {
    return null;
  }
  const counts = new Map<OriginType, number>();
  for (const origin of originTypes) {
    counts.set(origin, (counts.get(origin) ?? 0) + 1);
  }
  return MIX_ORDER.filter((origin) => counts.has(origin))
    .map((origin) => `${counts.get(origin)} ${MIX_WORD[origin]}`)
    .join(' · ');
}
