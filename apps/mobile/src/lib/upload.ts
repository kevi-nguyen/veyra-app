/** Pick, validate, compress, upload, and record a private visual asset. */
import { File, UploadType, type UploadResult } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import type { Database } from '@/lib/database.types';
import type { OriginType } from '@/lib/provenance';
import { supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase';

export type { OriginType };

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/heic', 'image/heif'];

/** Longest edge after resize; keeps uploads well under the 10MB cap. */
const MAX_DIMENSION = 2048;
const AVATAR_DIMENSION = 512;
const JPEG_QUALITY = 0.8;

export type VisualAsset = Pick<
  Database['public']['Tables']['visual_assets']['Row'],
  | 'id'
  | 'user_id'
  | 'storage_path'
  | 'width'
  | 'height'
  | 'origin_type'
  | 'verification_level'
  | 'source_url'
  | 'source_creator_name'
  | 'source_platform'
  | 'created_at'
>;

/** Selected everywhere a VisualAsset is read or returned. */
export const VISUAL_ASSET_COLUMNS =
  'id, user_id, storage_path, width, height, origin_type, verification_level, source_url, source_creator_name, source_platform, created_at';

/** Origin fields required by every visual-asset upload. */
export type OriginInput = {
  originType: OriginType;
  sourceUrl?: string | null;
  sourceCreatorName?: string | null;
  sourcePlatform?: string | null;
  aiTool?: string | null;
  /** Stored in owner-only visual_asset_ai_meta — never on visual_assets, where a public read could leak it. */
  aiPrompt?: string | null;
};

/** User-facing upload failure. `retryable: false` means picking a different image is the only fix. */
export class UploadError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean = true,
  ) {
    super(message);
    this.name = 'UploadError';
  }
}

const GENERIC_UPLOAD_MESSAGE = 'Upload failed. Check your connection and try again.';

export type PickedImage = {
  uri: string;
  width: number;
  height: number;
};

/**
 * Open the system photo library (no permission prompt — iOS PHPicker /
 * Android photo picker). Returns null when the user cancels; throws
 * UploadError for disallowed formats.
 */
export async function pickImageFromLibrary(options?: { squareCrop?: boolean }): Promise<PickedImage | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: options?.squareCrop ?? false,
    aspect: options?.squareCrop ? [1, 1] : undefined,
    // Full quality here; sizing + compression happen in prepareImage.
    quality: 1,
    exif: false,
  });
  if (result.canceled) {
    return null;
  }
  const asset = result.assets[0];
  if (asset.mimeType && !ALLOWED_MIME_TYPES.includes(asset.mimeType.toLowerCase())) {
    throw new UploadError('That format isn’t supported. Choose a JPG, PNG, or HEIC image.', false);
  }
  return { uri: asset.uri, width: asset.width, height: asset.height };
}

/** Batch picker used by Studio material selection; validation is identical to the single-image path. */
export async function pickImagesFromLibrary(limit: number = 10): Promise<PickedImage[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: Math.max(1, Math.min(limit, 10)),
    quality: 1,
    exif: false,
  });
  if (result.canceled) return [];
  return result.assets.map((asset) => {
    if (asset.mimeType && !ALLOWED_MIME_TYPES.includes(asset.mimeType.toLowerCase())) {
      throw new UploadError('One of those images uses an unsupported format. Choose JPG, PNG, or HEIC images.', false);
    }
    return { uri: asset.uri, width: asset.width, height: asset.height };
  });
}

export type PreparedImage = {
  uri: string;
  width: number;
  height: number;
};

/**
 * Resize to `maxDimension` on the longest edge and re-encode as JPEG (which
 * also converts HEIC and strips EXIF). The §7.4 10MB cap is checked on the
 * result; at 2048px/0.8 quality it should never trip, but a failure here is
 * not retryable — only a different image would help.
 */
export async function prepareImage(picked: PickedImage, maxDimension: number = MAX_DIMENSION): Promise<PreparedImage> {
  const context = ImageManipulator.manipulate(picked.uri);
  if (picked.width > maxDimension || picked.height > maxDimension) {
    context.resize(picked.width >= picked.height ? { width: maxDimension } : { height: maxDimension });
  }
  const image = await context.renderAsync();
  try {
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
    // expo-file-system is native-only. On web, ImageManipulator returns a
    // blob URL, so inspect the encoded Blob directly instead.
    const size =
      Platform.OS === 'web'
        ? await fetch(saved.uri)
            .then((response) => response.blob())
            .then((blob) => blob.size)
        : (new File(saved.uri).size ?? undefined);
    if (size != null && size > MAX_FILE_BYTES) {
      throw new UploadError('That image is too large (over 10MB). Try a smaller one.', false);
    }
    return { uri: saved.uri, width: saved.width, height: saved.height };
  } finally {
    image.release();
  }
}

/** `<user_id>/<prefix>-<timestamp>-<random>.jpg` per the 0003 path convention. */
export function newStoragePath(userId: string, prefix: 'asset' | 'avatar'): string {
  const stamp = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `${userId}/${prefix}-${stamp}-${rand}.jpg`;
}

/**
 * Upload a prepared JPEG to `storagePath` in the media bucket, reporting
 * progress as a 0..1 fraction. A 409 (object already exists) is treated as
 * success so a retry after the response was lost stays idempotent.
 */
export async function uploadToStorage(
  localUri: string,
  storagePath: string,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  if (!accessToken) {
    throw new UploadError('You need to be signed in to upload.', false);
  }

  const objectUrl = `${SUPABASE_URL}/storage/v1/object/media/${storagePath.split('/').map(encodeURIComponent).join('/')}`;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    apikey: SUPABASE_ANON_KEY,
    'Content-Type': 'image/jpeg',
    'x-upsert': 'false',
  };

  // expo-file-system upload tasks are unavailable in browsers. XHR accepts
  // the blob URL produced by ImageManipulator and retains upload progress,
  // keeping the same behavior as the native pipeline.
  if (Platform.OS === 'web') {
    const blob = await fetch(localUri).then((response) => response.blob());
    const result = await uploadBlobOnWeb(objectUrl, blob, headers, onProgress);
    if (isDuplicateObjectResponse(result)) {
      return;
    }
    if (result.status < 200 || result.status >= 300) {
      throw new UploadError(GENERIC_UPLOAD_MESSAGE);
    }
    onProgress?.(1);
    return;
  }

  const task = new File(localUri).createUploadTask(objectUrl, {
    httpMethod: 'POST',
    uploadType: UploadType.BINARY_CONTENT,
    headers,
    onProgress: (progress) => {
      if (onProgress && progress.totalBytes > 0) {
        onProgress(Math.min(1, progress.bytesSent / progress.totalBytes));
      }
    },
  });

  let result: UploadResult;
  try {
    result = await task.uploadAsync();
  } catch {
    throw new UploadError(GENERIC_UPLOAD_MESSAGE);
  }
  if (isDuplicateObjectResponse(result)) {
    // The object is already there — a previous attempt succeeded but the
    // response was lost. Treat the retry as done.
    return;
  }
  if (result.status < 200 || result.status >= 300) {
    throw new UploadError(GENERIC_UPLOAD_MESSAGE);
  }
  onProgress?.(1);
}

function uploadBlobOnWeb(
  url: string,
  blob: Blob,
  headers: Record<string, string>,
  onProgress?: (fraction: number) => void,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', url);
    Object.entries(headers).forEach(([name, value]) => request.setRequestHeader(name, value));
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(1, event.loaded / event.total));
      }
    };
    request.onload = () => resolve({ status: request.status, body: request.responseText });
    request.onerror = () => reject(new UploadError(GENERIC_UPLOAD_MESSAGE));
    request.onabort = () => reject(new UploadError(GENERIC_UPLOAD_MESSAGE));
    request.send(blob);
  });
}

/**
 * storage-api signals "object already exists" as HTTP 400 with statusCode
 * "409" in the JSON body (verified against local storage-api; some versions
 * use HTTP 409 directly).
 */
function isDuplicateObjectResponse(result: { status: number; body?: string }): boolean {
  if (result.status === 409) {
    return true;
  }
  if (result.status !== 400 || !result.body) {
    return false;
  }
  try {
    const parsed: unknown = JSON.parse(result.body);
    return (
      typeof parsed === 'object' &&
      parsed != null &&
      'statusCode' in parsed &&
      String((parsed as { statusCode: unknown }).statusCode) === '409'
    );
  } catch {
    return false;
  }
}

/**
 * Record the uploaded object as a reusable visual asset. RLS requires
 * `user_id = auth.uid()` and `verification_level = 'self_labeled'` (C7 — the
 * client can never claim a higher level).
 */
export async function createVisualAssetRow(params: {
  userId: string;
  storagePath: string;
  width: number;
  height: number;
  origin: OriginInput;
}): Promise<VisualAsset> {
  const { data, error } = await supabase
    .from('visual_assets')
    .insert({
      user_id: params.userId,
      storage_path: params.storagePath,
      width: params.width,
      height: params.height,
      origin_type: params.origin.originType,
      verification_level: 'self_labeled',
      source_url: params.origin.sourceUrl ?? null,
      source_creator_name: params.origin.sourceCreatorName ?? null,
      source_platform: params.origin.sourcePlatform ?? null,
      ai_tool: params.origin.aiTool ?? null,
    })
    .select(VISUAL_ASSET_COLUMNS)
    .single();
  if (error) {
    throw new UploadError('The image uploaded but couldn’t be saved. Try again.');
  }
  if (params.origin.aiPrompt) {
    // Best effort: the private prompt is optional metadata; losing it must
    // not fail (or un-retry-ably duplicate) an otherwise recorded asset.
    await supabase
      .from('visual_asset_ai_meta')
      .upsert({ asset_id: data.id, ai_prompt: params.origin.aiPrompt }, { onConflict: 'asset_id' });
  }
  return data;
}

/** Upload an avatar and persist its profile storage path. */
export async function uploadAvatar(
  userId: string,
  picked: PickedImage,
  previousPath: string | null,
  onProgress?: (fraction: number) => void,
): Promise<string> {
  const prepared = await prepareImage(picked, AVATAR_DIMENSION);
  const storagePath = newStoragePath(userId, 'avatar');
  await uploadToStorage(prepared.uri, storagePath, onProgress);
  const { error } = await supabase.from('profiles').update({ avatar_path: storagePath }).eq('id', userId);
  if (error) {
    throw new UploadError('The photo uploaded but couldn’t be saved. Try again.');
  }
  if (previousPath && previousPath.startsWith(`${userId}/`)) {
    // Best effort: an orphaned previous avatar is invisible (nothing
    // references it) and only the owner's folder is deletable anyway.
    await supabase.storage
      .from('media')
      .remove([previousPath])
      .catch(() => undefined);
  }
  return storagePath;
}

/** Shared user-facing message for upload failures outside UploadError. */
export function uploadErrorMessage(error: unknown): string {
  if (error instanceof UploadError) {
    return error.message;
  }
  return GENERIC_UPLOAD_MESSAGE;
}
