# Veyra mobile

Expo Router app for authoring Pieces and Capsules, arranging a World, exploring
other Worlds, and using quiet social actions.

```text
src/app/                 Routes
src/components/studio/   Capsule creation UI
src/components/world/    Discovery and World rendering
src/lib/queries/         Supabase query and command hooks
src/studio/              Draft document and editor controller
src/theme/               Shared native design tokens
```

From the repository root:

```sh
npm run mobile
npm run lint --workspace @veyra/mobile
npm run typecheck --workspace @veyra/mobile
npm run test --workspace @veyra/mobile
```
