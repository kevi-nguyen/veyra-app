import {
  ORIGIN_OPTIONS,
  originMixSummary,
  provenanceLabel,
  type OriginType,
  type VerificationLevel,
} from '@/lib/provenance';

const ORIGINS: OriginType[] = ['original', 'curated', 'remix', 'ai_generated', 'unknown'];
const LEVELS: VerificationLevel[] = [
  'self_labeled',
  'metadata_present',
  'captured_in_app',
  'credential_verified',
  'admin_verified',
];

describe('provenanceLabel', () => {
  it('states how originals were labeled, per verification level', () => {
    expect(provenanceLabel({ origin_type: 'original' })).toBe('Original · self-labeled');
    expect(provenanceLabel({ origin_type: 'original', verification_level: 'captured_in_app' })).toBe(
      'Original · captured in app',
    );
    expect(provenanceLabel({ origin_type: 'original', verification_level: 'admin_verified' })).toBe(
      'Original · admin verified',
    );
  });

  it('splits curated by whether a source was added', () => {
    expect(provenanceLabel({ origin_type: 'curated' })).toBe('Curated · source unknown');
    expect(provenanceLabel({ origin_type: 'curated', source_url: 'https://example.com' })).toBe(
      'Curated · source added',
    );
    expect(provenanceLabel({ origin_type: 'curated', source_creator_name: 'Ana' })).toBe('Curated · source added');
  });

  it('credits remixes via source fields or parent links', () => {
    expect(provenanceLabel({ origin_type: 'remix' })).toBe('Remix · self-labeled');
    expect(provenanceLabel({ origin_type: 'remix', parent_asset_id: 'a1' })).toBe('Remix · credited');
    expect(provenanceLabel({ origin_type: 'remix', parent_asset_id: 'a1' })).toBe('Remix · credited');
    expect(provenanceLabel({ origin_type: 'remix', source_platform: 'instagram' })).toBe('Remix · credited');
  });

  it('labels AI generation and unknown origin', () => {
    expect(provenanceLabel({ origin_type: 'ai_generated' })).toBe('AI-generated · self-labeled');
    expect(provenanceLabel({ origin_type: 'unknown' })).toBe('Unknown origin');
    // Unknown stays unqualified whatever the verification column says.
    expect(provenanceLabel({ origin_type: 'unknown', verification_level: 'admin_verified' })).toBe('Unknown origin');
  });

  it('never makes absolute claims (CLAUDE.md provenance rule)', () => {
    for (const origin_type of ORIGINS) {
      for (const verification_level of LEVELS) {
        const label = provenanceLabel({ origin_type, verification_level });
        expect(label).not.toMatch(/definitely|100%|verified original|human-made/i);
        // "admin verified" may only ever appear for the admin_verified level.
        if (verification_level !== 'admin_verified') {
          expect(label).not.toContain('admin verified');
        }
      }
    }
  });
});

describe('originMixSummary', () => {
  it('is null with nothing to summarize', () => {
    expect(originMixSummary([])).toBeNull();
  });

  it('counts and orders origins most-intentional first, regardless of input order', () => {
    expect(originMixSummary(['ai_generated', 'curated', 'original', 'curated'])).toBe('1 original · 2 curated · 1 AI');
  });

  it('omits origins that are not present', () => {
    expect(originMixSummary(['unknown'])).toBe('1 unknown');
    expect(originMixSummary(['remix', 'remix'])).toBe('2 remix');
  });
});

describe('ORIGIN_OPTIONS', () => {
  it('offers every origin_type exactly once (§7.12A upload question)', () => {
    expect(ORIGIN_OPTIONS.map((option) => option.value).sort()).toEqual([...ORIGINS].sort());
  });
});
