# Veyra

Veyra is a mobile publishing app for visual collections. Creators combine images, text, and color palettes into short editorial layouts, arrange them on a personal page, and share them on the web. Visitors can open a shared link in a browser without an account.

The project uses TypeScript across an Expo mobile app, a Next.js web app, and a shared library for composition and rendering. Supabase provides authentication, PostgreSQL, private media storage, and server-side cleanup.

## The publishing model

| Object | What it represents | What the creator controls |
| --- | --- | --- |
| **Piece** | A reusable image in a private library | Origin label, source credits, and default alt text |
| **Capsule** | An ordered composition of Pieces, text, and colors | Layout, crop, focal point, captions, alt text, and cover |
| **World** | A public profile that presents published Capsules | Opening Capsule, display order, typography, colors, and transitions |

A photograph can appear in several Capsules. Each placement stores its own crop, caption, and alt text, so a creator can use the same image as a full-width cover in one story and part of a three-image sequence in another.

Publishing the first Capsule makes the creator’s World public. Subsequent edits stay in a private draft until the creator publishes again. The public link stays the same across revisions.

## What’s implemented

### Mobile Studio

The React Native app uses Expo Router for navigation and TanStack Query for server data. Creators can pick and resize images, record how they were made, compose a draft, preview it as a visitor, and publish or unpublish it.

The editor supports five block types — **hero**, **spread**, **sequence**, **text**, and **palette** — and three themes — **Monograph**, **Journal**, and **Poster**. A published Capsule uses 4–10 distinct Pieces across at most 14 blocks. Publication checks include a matching hero and cover, alt text for each placement, and source information for curated or remixed images.

The editor keeps a local recovery copy of unsaved work. Recovery checks both the Capsule ID and the draft revision ID before restoring edits. [Editor controller](apps/mobile/src/studio/useDraftEditorController.ts) · [Draft persistence](apps/mobile/src/lib/queries/compositions.ts)

### Discovery and public pages

The mobile app shows featured Worlds, updates from creators you follow, and recently opened Worlds. The discovery query uses a cursor to load more results. Visitors can search public Worlds and Capsules. Signed-in users can follow creators, appreciate Capsules, block accounts, and submit reports. Public pages omit engagement counts. [Discovery queries](apps/mobile/src/lib/queries/worldDiscovery.ts)

The Next.js App Router renders public pages on the server and generates metadata for shared links.

| Web route | Purpose |
| --- | --- |
| `/[username]` | A World with its opening Capsule and ordered collection |
| `/[username]/capsules/[slug]` | A single published Capsule |
| `/api/media?path=…` | Redirects to a short-lived signed URL for publicly readable media |

### Shared rendering

Both apps use [`@veyra/capsule-domain`](packages/capsule-domain/src). Its [Zod schemas](packages/capsule-domain/src/document.ts) define valid documents, the [repository layer](packages/capsule-domain/src/repository.ts) normalizes database results, and the [render model](packages/capsule-domain/src/render-model.ts) resolves image placements, sequence columns, title treatment, and source credits.

The [native renderer](apps/mobile/src/components/studio/CapsuleRenderer.tsx) and [web renderer](apps/web/src/world/WorldRenderer.tsx) turn that model into platform-specific views. The [web renderer tests](apps/web/src/world/__tests__/production-renderer.test.tsx) check the HTML produced by the React components.

### Storage and publication

- **Publishing a revision.** A Capsule has separate pointers to its draft and published revisions. The PostgreSQL publication function validates the draft, promotes it, and creates a fresh draft in one transaction. [Publication logic](supabase/migrations/0017_publish_capsule.sql) · [Validation rules](supabase/migrations/0019_publication_and_provenance_hardening.sql)
- **Media access.** PostgreSQL row-level security governs access to private drafts and stored images. The web app requests signed URLs using the public Supabase key. Unpublishing removes access through that publication for new signing requests. Previously issued URLs can remain valid until they expire. [Storage policies](supabase/migrations/0020_clean_domain_cutover.sql) · [Path ownership](supabase/migrations/0025_media_path_ownership.sql)
- **Cleanup.** Removing an image Piece queues a cleanup job. The worker checks the owner’s folder and remaining references before removing media. Account deletion separately clears the caller’s files, including nested uploads, in bounded batches. [Cleanup worker](supabase/functions/media-cleanup-worker/index.ts) · [Account deletion](supabase/functions/delete-account/index.ts)

## Run locally

Use Node.js 22.x (22.13 or newer), npm, the Supabase CLI, and a running Docker-compatible container runtime. Run commands from the repository root. The local stack provides the backend for both apps.

```sh
npm ci
supabase start
supabase status
cp apps/mobile/.env.example apps/mobile/.env.local
cp apps/web/.env.example apps/web/.env.local
```

Set the following values in the two local files. Use the API URL and public anon key from `supabase status`. Keep the service-role key out of both clients.

| Value | Mobile | Web |
| --- | --- | --- |
| Supabase API URL | `EXPO_PUBLIC_SUPABASE_URL` | `NEXT_PUBLIC_SUPABASE_URL` |
| Supabase anon key | `EXPO_PUBLIC_SUPABASE_ANON_KEY` | `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| Web origin for links and metadata | `EXPO_PUBLIC_WEB_URL` | `NEXT_PUBLIC_SITE_URL` |

For local browser testing, set the web origin to `http://localhost:3000`. On a physical phone, use your computer’s LAN address for the API and web origin. The mobile PostHog and Sentry settings are optional. The sign-up screen links to `/terms` and `/privacy` on the configured web origin. Supply those pages before deployment.

Start each app in a separate terminal with `npm run mobile` and `npm run web`. To try the full publishing flow, create a mobile account, complete the profile, add at least four Pieces, and publish a Capsule. Open its share link in a browser, then edit the draft to see how the public version stays separate.

## Verification

| Command | Coverage |
| --- | --- |
| `npm run format:check` | Prettier formatting |
| `npm run lint` | Workspace lint rules |
| `npm run typecheck` | TypeScript across all workspaces |
| `npm test` | Mobile screens and editor behavior, shared domain rules, and web rendering |
| `supabase test db` | pgTAP tests for publication, access policies, discovery, and cleanup against the local database |
| `npm run build --workspace @veyra/web` | Next.js production build |

[GitHub Actions](.github/workflows/ci.yml) runs these checks on pull requests and pushes to `main`. The separate `release:verify` and `smoke:hosted` scripts target a linked Supabase project. Hosted smoke tests create and delete test data.

## Further reading

[Architecture](docs/architecture.md) · [QA checklist](docs/qa-checklist.md) · [Analytics events](docs/analytics-events.md) · [Moderation runbook](docs/moderation-runbook.md)
