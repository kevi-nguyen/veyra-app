import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { BottomCta, PublicNav } from '../../../../src/components/PublicChrome';
import { capsulePath, profilePath, publicMediaUrl } from '../../../../src/lib/site';
import { signPublicPaths } from '../../../../src/lib/supabase-server';
import { getPublicCapsulePageV2 } from '../../../../src/world/public-world';
import { CapsuleRendererV2 } from '../../../../src/world/WorldRenderer';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ username: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username, slug } = await params;
  const result = await getPublicCapsulePageV2(username, slug);
  if (!result) return { title: 'Capsule unavailable' };
  const { capsule, world } = result;
  const cover = capsule.pieces.find((piece) => piece.id === capsule.coverPieceId)?.path;
  const description = capsule.deck || `A Capsule by @${world.username} on Veyra.`;
  const image = publicMediaUrl(cover ?? null);
  return {
    title: capsule.title,
    description,
    alternates: { canonical: capsulePath(world.username, capsule.slug) },
    openGraph: { title: capsule.title, description, type: 'article', images: image ? [{ url: image }] : undefined },
  };
}

export default async function CapsulePage({ params }: Props) {
  const { username, slug } = await params;
  const result = await getPublicCapsulePageV2(username, slug);
  if (!result) notFound();
  const signed = await signPublicPaths(result.capsule.pieces.map((piece) => piece.path));
  return (
    <main>
      <PublicNav backHref={profilePath(result.world.username)} />
      <CapsuleRendererV2 capsule={result.capsule} urls={signed} standalone />
      <BottomCta />
    </main>
  );
}
