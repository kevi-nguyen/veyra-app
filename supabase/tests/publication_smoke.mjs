import { createClient } from '@supabase/supabase-js';
import WebSocket from 'ws';

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const capsulesTable = process.env.CAPSULES_TABLE ?? 'capsules';
const publishedRelation = process.env.CAPSULES_PUBLISHED_RELATION ?? 'capsules_current_published_fkey';
if (!url || !anonKey || !serviceKey) throw new Error('Missing local Supabase environment.');

const clientOptions = { auth: { persistSession: false }, realtime: { transport: WebSocket } };
const admin = createClient(url, serviceKey, clientOptions);
const visitor = createClient(url, anonKey, clientOptions);
const token = Date.now().toString(36);
const email = `phase5-${token}@test.local`;
const password = `GateB-${token}-pass`;
const username = `gateb${token}`.slice(0, 24);
let userId;
let storagePath;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

try {
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;
  userId = created.data.user.id;
  storagePath = `${userId}/publication.jpg`;
  const profile = await admin
    .from('profiles')
    .update({ username, display_name: 'Publication Test' })
    .eq('id', userId);
  if (profile.error) throw profile.error;

  const owner = createClient(url, anonKey, clientOptions);
  const signedIn = await owner.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  const upload = await owner.storage.from('media').upload(storagePath, new Uint8Array([255, 216, 255, 217]), {
    contentType: 'image/jpeg',
  });
  if (upload.error) throw upload.error;
  const asset = await owner
    .from('visual_assets')
    .insert({ user_id: userId, storage_path: storagePath, origin_type: 'original', width: 1, height: 1 })
    .select('id')
    .single();
  if (asset.error) throw asset.error;
  const piece = await owner.rpc('create_image_piece', {
    p_asset_id: asset.data.id,
    p_default_alt_text: 'Publication test image',
  });
  if (piece.error) throw piece.error;
  const pieceIds = [piece.data];
  for (let index = 2; index <= 4; index += 1) {
    const extraAsset = await owner
      .from('visual_assets')
      .insert({
        user_id: userId,
        storage_path: `${userId}/publication-${index}.jpg`,
        origin_type: 'original',
        width: 1,
        height: 1,
      })
      .select('id')
      .single();
    if (extraAsset.error) throw extraAsset.error;
    const extraPiece = await owner.rpc('create_image_piece', {
      p_asset_id: extraAsset.data.id,
      p_default_alt_text: `Publication test image ${index}`,
    });
    if (extraPiece.error) throw extraPiece.error;
    pieceIds.push(extraPiece.data);
  }
  const capsule = await owner.rpc('create_draft_capsule', {
    p_slug: `publication-${token}`,
    p_title: 'Publication Test Capsule',
  });
  if (capsule.error) throw capsule.error;
  const blocks = [
    {
      type: 'hero',
      variant: 'quiet',
      config: {},
      placements: [
        {
          pieceId: piece.data,
          focalX: 0.25,
          focalY: 0.75,
          cropMode: 'cover',
          altText: 'Publication test image',
        },
      ],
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
        altText: `Publication test image ${index + 2}`,
      })),
    },
  ];
  const saved = await owner.rpc('save_capsule_draft', {
    p_capsule_id: capsule.data,
    p_title: 'Publication Test Capsule',
    p_deck: 'Published through the real client.',
    p_theme_key: 'monograph',
    p_cover_piece_id: piece.data,
    p_blocks: blocks,
  });
  if (saved.error) throw saved.error;
  const published = await owner.rpc('publish_capsule', { p_capsule_id: capsule.data });
  if (published.error) throw published.error;

  const publicProfile = await visitor.from('profiles').select('id, is_published').eq('username', username).single();
  if (publicProfile.error) throw publicProfile.error;
  check(publicProfile.data.is_published, 'World was not public.');
  const publicCapsule = await visitor
    .from(capsulesTable)
    .select(
      `id, slug, capsule_revisions!${publishedRelation} (
      id, title, deck, theme_key, cover_piece_id,
      capsule_blocks ( id, block_type, position, variant, config,
        capsule_block_pieces ( piece_id, position, crop_mode, focal_x, focal_y, caption, alt_text ) )
    )`,
    )
    .eq('id', capsule.data)
    .single();
  if (publicCapsule.error) throw publicCapsule.error;
  check(
    publicCapsule.data.capsule_revisions.title === 'Publication Test Capsule',
    'Public document shape did not resolve.',
  );
  const signedMedia = await visitor.storage.from('media').createSignedUrl(storagePath, 60);
  if (signedMedia.error || !signedMedia.data.signedUrl)
    throw signedMedia.error ?? new Error('Public media did not sign.');

  const draftEdit = await owner.rpc('save_capsule_draft', {
    p_capsule_id: capsule.data,
    p_title: 'Private next edit',
    p_deck: null,
    p_theme_key: 'poster',
    p_cover_piece_id: piece.data,
    p_blocks: [{ ...blocks[0], variant: 'type-over-image' }],
  });
  if (draftEdit.error) throw draftEdit.error;
  const stable = await visitor.from('capsule_revisions').select('title').eq('capsule_id', capsule.data).single();
  if (stable.error) throw stable.error;
  check(stable.data.title === 'Publication Test Capsule', 'Private edit mutated the live revision.');

  const revoked = await owner.rpc('unpublish_capsule', { p_capsule_id: capsule.data });
  if (revoked.error) throw revoked.error;
  const hidden = await visitor.from(capsulesTable).select('id').eq('id', capsule.data).maybeSingle();
  if (hidden.error) throw hidden.error;
  check(hidden.data === null, 'Revoked Capsule remained anonymously readable.');
  const deniedMedia = await visitor.storage.from('media').createSignedUrl(storagePath, 60);
  check(Boolean(deniedMedia.error), 'Revocation did not block a new signed URL.');

  process.stdout.write('Publication smoke passed.\n');
} finally {
  if (storagePath) await admin.storage.from('media').remove([storagePath]);
  if (userId) await admin.auth.admin.deleteUser(userId);
}
