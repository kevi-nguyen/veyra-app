# Release QA

## Automated

- [ ] `npm run typecheck`
- [ ] `npm run lint`
- [ ] `npm run test`
- [ ] `npm run format:check`
- [ ] `npm run build --workspace @veyra/web`
- [ ] `npx supabase test db`
- [ ] `npm run release:verify`
- [ ] `npm run smoke:hosted`

## Mobile

- [ ] Sign up, username claim, login, password reset, logout, and session restore
- [ ] Onboarding completes once and profile editing persists
- [ ] Batch Piece import records provenance and recovers cleanly after failure
- [ ] A draft survives navigation and restart without an endless loading state
- [ ] Studio composition, reorder, captions, crops, and theme changes persist
- [ ] Publication readiness explains missing requirements
- [ ] Publish, revise, republish, and unpublish preserve the immutable live revision
- [ ] World title, theme, opening Capsule, entrance, transition, and ordering persist
- [ ] Featured, following, and new discovery open the correct World
- [ ] Follow, appreciate, block, report, share, and delete-account flows succeed
- [ ] Empty, offline, loading, and retry states terminate clearly

## Public web

- [ ] A public World and Capsule match the native render model
- [ ] Draft, revoked, removed, blocked, and unknown content is unavailable
- [ ] Signed media works only for content reachable from a published revision
- [ ] Metadata and canonical links use the production origin
- [ ] Keyboard navigation, focus, alt text, landmarks, and responsive layouts work

## Release surfaces

- [ ] Mobile production environment points to hosted Supabase and the canonical web origin
- [ ] Web production environment contains only public client credentials
- [ ] Sentry and PostHog are either configured or intentionally no-op
- [ ] Database migrations, web release, and mobile build identify the same commit
