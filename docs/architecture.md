# Canonical architecture

## Product model

A profile becomes public when its first Capsule is published. The public profile
is a World: an ordered presentation of the creator's published Capsules with a
chosen theme, opening Capsule, entrance treatment, and transition style.

A Capsule has stable identity and separate draft and published revision
pointers. Editing a published Capsule changes only its private draft until the
creator publishes again. A published revision is immutable.

A Piece wraps one provenance-labelled visual asset. Pieces stay private unless
they appear in a published Capsule. Public media access follows the same rule.

Follows and Capsule appreciation provide quiet recognition without public
counts. Discovery exposes deterministic `featured`, `following`, and `new`
strands. User blocks are enforced by database policies and commands.

## Runtime boundaries

```text
Expo mobile ─┐
             ├─ Supabase Auth, Postgres, Storage, and Edge Functions
Next.js web ─┘
      │
      └─ packages/capsule-domain
         validation → repository normalization → render model
```

- Mobile owns authentication, onboarding, Piece upload, Studio, World settings,
  discovery, follows, appreciation, reporting, and account controls.
- Web renders public Worlds and Capsules and creates their metadata.
- `packages/capsule-domain` prevents native and web renderers from inventing
  different document semantics.
- Postgres owns visibility, publication invariants, ordering, moderation
  boundaries, and media authorization.

## Canonical routes

Mobile:

- `/(tabs)` — Worlds, Create, You
- `/studio/*` — Piece library, drafting, editing, ordering, and World settings
- `/world/[username]` — public World
- `/world/[username]/capsules/[slug]` — public Capsule

Web:

- `/[username]` — public World
- `/[username]/capsules/[slug]` — public Capsule

There are no compatibility routes for retired object types.

## Release contract

The migration chain through `0025_media_path_ownership.sql` is the only
supported hosted schema. `npm run release:verify` checks the linked project and
edge functions; `npm run smoke:hosted` exercises creation, publication, public
access, revocation, discovery, social actions, blocking, media cleanup, and
account deletion against it.
