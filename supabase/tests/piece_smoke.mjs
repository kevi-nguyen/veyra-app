/** Piece creation, isolation, draft seeding, and account-deletion smoke test. */
import assert from 'node:assert/strict';

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const capsulesTable = process.env.CAPSULES_TABLE ?? 'capsules';

assert(url, 'SUPABASE_URL is required');
assert(anonKey, 'SUPABASE_ANON_KEY is required');
assert(serviceRoleKey, 'SUPABASE_SERVICE_ROLE_KEY is required');

const createdUserIds = [];
const uploadedPaths = [];

const fakeJpeg = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(256, 0x20),
  Buffer.from([0xff, 0xd9]),
]);

async function request(endpoint, options = {}) {
  const key = options.key ?? anonKey;
  const token = options.token ?? key;
  const headers = { apikey: key, Authorization: `Bearer ${token}`, ...(options.headers ?? {}) };
  if (options.json !== undefined) headers['Content-Type'] = 'application/json';
  if (options.prefer) headers.Prefer = options.prefer;

  const response = await fetch(endpoint, {
    method: options.method ?? 'GET',
    headers,
    body: options.json === undefined ? options.body : JSON.stringify(options.json),
  });
  const text = await response.text();
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }
  if (options.expectStatus !== undefined) {
    assert.equal(
      response.status,
      options.expectStatus,
      `${options.context ?? 'request'}: expected ${options.expectStatus}, got ${response.status} (${text.slice(0, 200)})`,
    );
    return payload;
  }
  if (!response.ok) {
    const message = typeof payload === 'object' && payload ? payload.message || payload.msg || payload.hint : payload;
    throw new Error(`${options.context ?? 'request'} failed (${response.status}): ${message ?? 'unknown error'}`);
  }
  return payload;
}

async function rest(table, { key, token, method = 'GET', query = {}, json, prefer, context, expectStatus }) {
  const endpoint = new URL(`/rest/v1/${table}`, url);
  for (const [k, value] of Object.entries(query)) endpoint.searchParams.set(k, value);
  return request(endpoint, { key, token, method, json, prefer, context, expectStatus });
}

async function rpc(name, { token, json, context, expectStatus }) {
  return request(new URL(`/rest/v1/rpc/${name}`, url), {
    token,
    method: 'POST',
    json,
    context,
    expectStatus,
  });
}

async function createTestUser(label, suffix) {
  const payload = await request(new URL('/auth/v1/signup', url), {
    method: 'POST',
    json: { email: `p3piece-${label}-${suffix}@test.local`, password: 'p3-smoke-password' },
    context: `sign up user ${label}`,
  });
  assert(payload.user, `sign up user ${label} returned no user`);
  assert(payload.access_token, 'Local email confirmation must be disabled for this smoke test');
  createdUserIds.push(payload.user.id);
  return { token: payload.access_token, id: payload.user.id };
}

async function uploadObject(user, path, context) {
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  await request(new URL(`/storage/v1/object/media/${encoded}`, url), {
    token: user.token,
    method: 'POST',
    headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'false' },
    body: fakeJpeg,
    context,
  });
  uploadedPaths.push(path);
}

async function signPaths(user, paths, context) {
  const items = await request(new URL('/storage/v1/object/sign/media', url), {
    token: user.token,
    method: 'POST',
    json: { expiresIn: 3600, paths },
    context,
  });
  assert(Array.isArray(items), `${context}: expected an array`);
  return items;
}

const suffix = Date.now().toString(36);
let failure;

try {
  const userA = await createTestUser('a', suffix);
  const userB = await createTestUser('b', suffix);

  const assetPath = `${userA.id}/piece-${suffix}.jpg`;
  await uploadObject(userA, assetPath, 'upload own asset');

  const [asset] = await rest('visual_assets', {
    token: userA.token,
    method: 'POST',
    query: { select: 'id' },
    json: {
      user_id: userA.id,
      storage_path: assetPath,
      width: 2048,
      height: 1365,
      origin_type: 'original',
      verification_level: 'self_labeled',
    },
    prefer: 'return=representation',
    context: 'insert visual_assets row',
  });

  // create_image_piece wraps the owned asset atomically.
  const pieceId = await rpc('create_image_piece', {
    token: userA.token,
    json: { p_asset_id: asset.id, p_default_alt_text: 'a shoreline' },
    context: 'A wraps own asset as a Piece',
  });
  assert(typeof pieceId === 'string' && pieceId.length > 0, 'create_image_piece must return a piece id');

  // Owner reads the Piece + its image binding.
  const ownPieces = await rest('pieces', {
    token: userA.token,
    query: { id: `eq.${pieceId}`, select: 'id,kind,status' },
    context: 'A reads own Piece',
  });
  assert.equal(ownPieces.length, 1, 'owner must read their Piece');
  assert.equal(ownPieces[0].kind, 'image', 'Piece kind is image');
  const ownBinding = await rest('image_pieces', {
    token: userA.token,
    query: { piece_id: `eq.${pieceId}`, select: 'asset_id,default_alt_text' },
    context: 'A reads own image binding',
  });
  assert.equal(ownBinding.length, 1, 'owner must read the image binding');
  assert.equal(ownBinding[0].asset_id, asset.id, 'binding points at the uploaded asset');
  assert.equal(ownBinding[0].default_alt_text, 'a shoreline', 'default alt text stored');

  // Idempotency: a second call returns the same Piece, no duplicate binding.
  const pieceIdAgain = await rpc('create_image_piece', {
    token: userA.token,
    json: { p_asset_id: asset.id },
    context: 'A re-wraps the same asset (idempotent)',
  });
  assert.equal(pieceIdAgain, pieceId, 'create_image_piece is idempotent per asset');
  const bindings = await rest('image_pieces', {
    token: userA.token,
    query: { asset_id: `eq.${asset.id}`, select: 'piece_id' },
    context: 'A counts bindings for the asset',
  });
  assert.equal(bindings.length, 1, 'idempotent call created no duplicate binding');

  // Isolation: B cannot read A's private Piece, nor sign its (unplaced) asset.
  const bPieces = await rest('pieces', {
    token: userB.token,
    query: { id: `eq.${pieceId}`, select: 'id' },
    context: 'B tries to read A private Piece',
  });
  assert.equal(bPieces.length, 0, 'a private Piece must not be readable by another user');
  const [bSign] = await signPaths(userB, [assetPath], 'B signs A private asset');
  assert(!bSign.signedURL, 'an unplaced private asset must not be signable by another user');

  // Cross-owner: B cannot wrap A's asset (owns_asset gate → 42501 → HTTP 403).
  await rpc('create_image_piece', {
    token: userB.token,
    json: { p_asset_id: asset.id },
    expectStatus: 403,
    context: 'B cannot wrap A asset',
  });

  // create_draft_capsule seeds a draft the owner sees and B does not.
  const capsuleId = await rpc('create_draft_capsule', {
    token: userA.token,
    json: { p_slug: `p3-draft-${suffix}`, p_title: 'Lisbon Away Day' },
    context: 'A starts a draft capsule',
  });
  assert(typeof capsuleId === 'string' && capsuleId.length > 0, 'create_draft_capsule must return a capsule id');
  const [ownCapsule] = await rest(capsulesTable, {
    token: userA.token,
    query: { id: `eq.${capsuleId}`, select: 'id,slug,status,current_draft_revision_id' },
    context: 'A reads own draft capsule',
  });
  assert(ownCapsule, 'owner must read their draft capsule');
  assert(ownCapsule.current_draft_revision_id, 'draft pointer must be set');
  const revisions = await rest('capsule_revisions', {
    token: userA.token,
    query: { capsule_id: `eq.${capsuleId}`, select: 'revision_number,state,title' },
    context: 'A reads the draft revision',
  });
  assert.equal(revisions.length, 1, 'exactly one revision');
  assert.equal(revisions[0].revision_number, 1, 'revision 1');
  assert.equal(revisions[0].state, 'draft', 'revision is a draft');
  assert.equal(revisions[0].title, 'Lisbon Away Day', 'revision title matches');
  const bCapsules = await rest(capsulesTable, {
    token: userB.token,
    query: { id: `eq.${capsuleId}`, select: 'id' },
    context: 'B tries to read A draft capsule',
  });
  assert.equal(bCapsules.length, 0, 'an unpublished draft capsule must be hidden from another user');

  await rpc('save_capsule_draft', {
    token: userA.token,
    json: {
      p_capsule_id: capsuleId,
      p_title: 'Lisbon Away Day',
      p_deck: null,
      p_theme_key: 'monograph',
      p_cover_piece_id: pieceId,
      p_blocks: [
        {
          type: 'hero',
          variant: 'quiet',
          config: {},
          placements: [
            {
              pieceId,
              position: 0,
              cropMode: 'cover',
              focalX: 0.5,
              focalY: 0.5,
              altText: 'a shoreline',
            },
          ],
        },
      ],
    },
    context: 'A saves a Piece into the draft',
  });

  // Drop A from the cleanup list before exercising the full account cascade.
  const aIndex = createdUserIds.indexOf(userA.id);
  if (aIndex >= 0) createdUserIds.splice(aIndex, 1);
  await request(new URL(`/auth/v1/admin/users/${userA.id}`, url), {
    key: serviceRoleKey,
    token: serviceRoleKey,
    method: 'DELETE',
    context: 'delete account A (bound + placed Piece)',
  });
  const goneCapsules = await rest(capsulesTable, {
    key: serviceRoleKey,
    token: serviceRoleKey,
    query: { id: `eq.${capsuleId}`, select: 'id' },
    context: 'verify A capsule purged',
  });
  assert.equal(goneCapsules.length, 0, 'account deletion cascaded the capsule away');

  console.log('Piece-library smoke test passed.');
} catch (error) {
  failure = error;
} finally {
  const cleanupErrors = [];
  if (uploadedPaths.length > 0) {
    try {
      await request(new URL('/storage/v1/object/media', url), {
        key: serviceRoleKey,
        token: serviceRoleKey,
        method: 'DELETE',
        json: { prefixes: uploadedPaths },
        context: 'clean up storage objects',
      });
    } catch (error) {
      cleanupErrors.push(error);
    }
  }
  for (const userId of createdUserIds) {
    try {
      await request(new URL(`/auth/v1/admin/users/${userId}`, url), {
        key: serviceRoleKey,
        token: serviceRoleKey,
        method: 'DELETE',
        context: `clean up user ${userId}`,
      });
    } catch (error) {
      cleanupErrors.push(error);
    }
  }
  if (!failure && cleanupErrors.length > 0) {
    failure = new AggregateError(cleanupErrors, 'Failed to clean up P3 smoke-test resources');
  }
}

if (failure) throw failure;
