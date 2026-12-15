# Analytics Events — Authored Worlds

PostHog EU is the analytics backend and Sentry is error tracking. Both are no-ops until their client
environment variables are configured. Analytics is manual-only: no autocapture, session replay, PII,
free text, URLs, prompts, or public engagement counts.

The typed union in `apps/mobile/src/lib/analytics.ts` is canonical. Props are limited to bounded enums,
booleans, and counts; `identify()` receives only the Supabase user UUID.

## Environment

| Variable | Purpose |
|---|---|
| `EXPO_PUBLIC_POSTHOG_API_KEY` | PostHog EU project key; host is fixed to `eu.i.posthog.com`. |
| `EXPO_PUBLIC_SENTRY_DSN` | React Native Sentry project DSN. |

## Catalogue

| Event | Meaning |
|---|---|
| `session_started` | App root mounted. |
| `user_signed_up` | Authentication signup succeeded. |
| `onboarding_started`, `onboarding_completed`, `profile_created`, `profile_edited` | Identity setup lifecycle. |
| `visual_asset_uploaded`, `origin_label_selected`, `piece_created` | Reusable Piece creation and provenance. |
| `first_capsule_started`, `second_capsule_started` | Authorship starts or continues. |
| `pieces_selected`, `starting_composition_selected`, `composition_edited` | Bounded Studio decisions. |
| `visitor_preview_viewed`, `publication_check_failed` | Publication readiness. |
| `capsule_published`, `profile_published` | Stable Capsule/World publication. |
| `public_world_viewed`, `public_capsule_viewed`, `capsule_depth_reached` | Native visitor consumption. |
| `worlds_viewed`, `world_entered` | Deterministic distribution and contextual entry. |
| `world_followed`, `capsule_appreciated` | Quiet native social consequence; no count is emitted. |
| `profile_shared`, `capsule_shared` | External sharing completed or a public link copied. |
| `report_submitted` | A private moderation report was submitted for a user, Capsule, or Piece. |

## Funnels

- Publication: `first_capsule_started` → `pieces_selected` →
  `starting_composition_selected` → `visitor_preview_viewed` → `capsule_published` → share.
- Native consequence: `worlds_viewed` → `world_entered` → `world_followed` or
  `capsule_appreciated` → `second_capsule_started`.

The public web carries no client analytics until a separate consent decision is recorded.
