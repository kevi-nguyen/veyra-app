import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { profilePath, publicMediaUrl } from '../../src/lib/site';
import { signPublicPaths } from '../../src/lib/supabase-server';
import { getPublicWorldV2 } from '../../src/world/public-world';
import { WorldRendererV2 } from '../../src/world/WorldRenderer';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  const world = await getPublicWorldV2(username);
  if (!world) return { title: 'World unavailable' };
  const cover =
    world.coverPiece?.path ??
    world.capsules[0]?.pieces.find((piece) => piece.id === world.capsules[0]?.coverPieceId)?.path;
  const description = world.manifesto || `Enter ${world.worldTitle}, a taste world by @${world.username}.`;
  const image = publicMediaUrl(cover ?? null);
  return {
    title: world.worldTitle,
    description,
    alternates: { canonical: profilePath(world.username) },
    openGraph: { title: world.worldTitle, description, type: 'profile', images: image ? [{ url: image }] : undefined },
  };
}

export default async function WorldPage({ params }: Props) {
  const { username } = await params;
  const world = await getPublicWorldV2(username);
  if (!world) notFound();
  const signed = await signPublicPaths([
    ...(world.coverPiece ? [world.coverPiece.path] : []),
    ...world.capsules.flatMap((capsule) => capsule.pieces.map((piece) => piece.path)),
  ]);
  return <WorldRendererV2 world={world} urls={signed} />;
}
