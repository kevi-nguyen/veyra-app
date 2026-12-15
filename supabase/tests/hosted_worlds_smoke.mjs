import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import WebSocket from 'ws';

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
assert(url && anonKey && serviceKey, 'SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY are required.');

const options = {
  auth: { persistSession: false, autoRefreshToken: false },
  realtime: { transport: WebSocket },
};
const admin = createClient(url, serviceKey, options);
const visitor = createClient(url, anonKey, options);
const token = Date.now().toString(36);
const users = [];
const paths = [];

async function createActor(label) {
  const email = `worlds-${label}-${token}@test.local`;
  const password = `Worlds-${label}-${token}-pass`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;
  const id = created.data.user.id;
  users.push(id);
  const username = `w${label}${token}`.slice(0, 24).toLowerCase();
  const profile = await admin
    .from('profiles')
    .update({ username, display_name: `World ${label}`, world_title: `World ${label}` })
    .eq('id', id);
  if (profile.error) throw profile.error;
  const client = createClient(url, anonKey, options);
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  return { id, username, client };
}

async function publish(actor, label) {
  const storagePath = `${actor.id}/worlds-${label}-${token}.jpg`;
  paths.push(storagePath);
  const upload = await actor.client.storage
    .from('media')
    .upload(storagePath, new Uint8Array([255, 216, 255, 217]), { contentType: 'image/jpeg' });
  if (upload.error) throw upload.error;
  const asset = await actor.client
    .from('visual_assets')
    .insert({ user_id: actor.id, storage_path: storagePath, origin_type: 'original', width: 1, height: 1 })
    .select('id')
    .single();
  if (asset.error) throw asset.error;
  const piece = await actor.client.rpc('create_image_piece', {
    p_asset_id: asset.data.id,
    p_default_alt_text: `${label} image`,
  });
  if (piece.error) throw piece.error;
  const pieceIds = [piece.data];
  for (let index = 2; index <= 4; index += 1) {
    const extraPath = `${actor.id}/worlds-${label}-${token}-${index}.jpg`;
    paths.push(extraPath);
    const extraAsset = await actor.client
      .from('visual_assets')
      .insert({
        user_id: actor.id,
        storage_path: extraPath,
        origin_type: 'original',
        width: 1,
        height: 1,
      })
      .select('id')
      .single();
    if (extraAsset.error) throw extraAsset.error;
    const extraPiece = await actor.client.rpc('create_image_piece', {
      p_asset_id: extraAsset.data.id,
      p_default_alt_text: `${label} image ${index}`,
    });
    if (extraPiece.error) throw extraPiece.error;
    pieceIds.push(extraPiece.data);
  }
  const capsule = await actor.client.rpc('create_draft_capsule', {
    p_slug: `worlds-${label}-${token}`,
    p_title: `${label} opening`,
  });
  if (capsule.error) throw capsule.error;
  const saved = await actor.client.rpc('save_capsule_draft', {
    p_capsule_id: capsule.data,
    p_title: `${label} opening`,
    p_deck: 'Hosted Worlds security smoke.',
    p_theme_key: label === 'alpha' ? 'monograph' : 'journal',
    p_cover_piece_id: piece.data,
    p_blocks: [
      {
        type: 'hero',
        variant: 'quiet',
        config: {},
        placements: [{ pieceId: piece.data, focalX: 0.5, focalY: 0.5, cropMode: 'cover', altText: `${label} image` }],
      },
      {
        type: 'sequence',
        variant: 'triptych',
        config: {},
        placements: pieceIds.slice(1).map((pieceId, index) => ({
          pieceId,
          focalX: 0.5,
          focalY: 0.5,
          cropMode: 'cover',
          altText: `${label} image ${index + 2}`,
        })),
      },
    ],
  });
  if (saved.error) throw saved.error;
  const published = await actor.client.rpc('publish_capsule', { p_capsule_id: capsule.data });
  if (published.error) throw published.error;
  return capsule.data;
}

try {
  const alpha = await createActor('alpha');
  const viewer = await createActor('viewer');
  const blocked = await createActor('blocked');
  const alphaCapsule = await publish(alpha, 'alpha');
  const blockedCapsule = await publish(blocked, 'blocked');

  const anonymousNew = await visitor.rpc('discover_worlds', { p_strand: 'new', p_limit: 50 });
  if (anonymousNew.error) throw anonymousNew.error;
  assert(
    anonymousNew.data.some((row) => row.username === alpha.username),
    'Published Alpha World missing from discovery.',
  );
  assert(
    anonymousNew.data.some((row) => row.username === blocked.username),
    'Published Blocked World missing before block.',
  );

  const followed = await viewer.client.from('follows').insert({ follower_id: viewer.id, following_id: alpha.id });
  if (followed.error) throw followed.error;
  const following = await viewer.client.rpc('discover_worlds', { p_strand: 'following', p_limit: 20 });
  if (following.error) throw following.error;
  assert(
    following.data.some((row) => row.username === alpha.username),
    'Followed World missing from following strand.',
  );

  const appreciated = await viewer.client
    .from('capsule_appreciations')
    .insert({ user_id: viewer.id, capsule_id: alphaCapsule });
  if (appreciated.error) throw appreciated.error;
  const recognition = await alpha.client.rpc('world_recognition', { p_limit: 20 });
  if (recognition.error) throw recognition.error;
  assert(recognition.data.length >= 2, 'Creator did not receive follow and appreciation recognition.');

  const block = await blocked.client.from('blocks').insert({ blocker_id: blocked.id, blocked_id: viewer.id });
  if (block.error) throw block.error;
  const afterBlock = await viewer.client.rpc('discover_worlds', { p_strand: 'new', p_limit: 50 });
  if (afterBlock.error) throw afterBlock.error;
  assert(!afterBlock.data.some((row) => row.username === blocked.username), 'Blocked World remained in discovery.');

  const forbiddenFollow = await viewer.client
    .from('follows')
    .insert({ follower_id: viewer.id, following_id: blocked.id });
  assert(forbiddenFollow.error, 'Blocked viewer was allowed to follow.');
  const forbiddenAppreciation = await viewer.client
    .from('capsule_appreciations')
    .insert({ user_id: viewer.id, capsule_id: blockedCapsule });
  assert(forbiddenAppreciation.error, 'Blocked viewer was allowed to appreciate.');

  console.log('Hosted Worlds discovery/follow/appreciation/block smoke passed.');
} finally {
  if (paths.length) await admin.storage.from('media').remove(paths);
  for (const userId of users.reverse()) await admin.auth.admin.deleteUser(userId);
}
