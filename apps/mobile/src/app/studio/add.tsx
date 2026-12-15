import { Feather } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { OriginSheet } from '@/components/OriginSheet';
import { Button, Sheet } from '@/components/ui';
import { useUploadAsset } from '@/hooks/useUploadAsset';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { ORIGIN_QUESTION } from '@/lib/provenance';
import { useCreateImagePiece, useImportOrphans } from '@/lib/queries/pieces';
import { useSignedUrls } from '@/lib/signedUrls';
import {
  pickImagesFromLibrary,
  uploadErrorMessage,
  type OriginInput,
  type PickedImage,
  type VisualAsset,
} from '@/lib/upload';
import { color, radius, screenPadding, space, type } from '@/theme/tokens';

/** Batch import with resumable upload and idempotent Piece creation. */
export default function StudioAdd() {
  const router = useRouter();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const upload = useUploadAsset();
  const createPiece = useCreateImagePiece();
  // Persistent recovery: assets uploaded but never wrapped as a Piece (from a
  // prior failed import) survive an app restart because they live in the DB, not
  // component state. Exclude any we've already wrapped this session.
  const orphans = useImportOrphans(userId);

  const [pendingPick, setPendingPick] = useState<PickedImage | null>(null);
  const [queuedPicks, setQueuedPicks] = useState<PickedImage[]>([]);
  const [added, setAdded] = useState<VisualAsset[]>([]);
  /** Uploaded but not yet wrapped as a Piece — the in-session finish-retry anchor. */
  const [orphanAsset, setOrphanAsset] = useState<VisualAsset | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [finishError, setFinishError] = useState<string | null>(null);

  const addedIds = new Set(added.map((asset) => asset.id));
  const recoverable = (orphans.data ?? []).filter((asset) => !addedIds.has(asset.id));

  const addedUrls = useSignedUrls(added.map((asset) => asset.storage_path));
  const recoverableUrls = useSignedUrls(recoverable.map((asset) => asset.storage_path));

  const advanceQueue = () => {
    const [next, ...rest] = queuedPicks;
    setQueuedPicks(rest);
    setPendingPick(next ?? null);
  };

  /** Wrap an uploaded asset as a Piece; on failure keep it for finish-retry. */
  const finishPiece = async (asset: VisualAsset) => {
    setFinishError(null);
    setOrphanAsset(asset);
    try {
      await createPiece.mutateAsync({ assetId: asset.id });
      track('piece_created', { origin_type: asset.origin_type });
      setAdded((prev) => [asset, ...prev]);
      setOrphanAsset(null);
      upload.reset();
      advanceQueue();
    } catch {
      setFinishError('The image uploaded but couldn’t be added to your library. Try finishing it.');
    }
  };

  const pickNext = async () => {
    if (upload.busy || createPiece.isPending) {
      return;
    }
    setPickError(null);
    setFinishError(null);
    let picked: PickedImage[];
    try {
      picked = await pickImagesFromLibrary(Math.max(1, 10 - added.length));
    } catch (error) {
      setPickError(uploadErrorMessage(error));
      return;
    }
    if (!picked.length) {
      return;
    }
    upload.reset();
    setOrphanAsset(null);
    const [first, ...rest] = picked;
    setPendingPick(first);
    setQueuedPicks(rest);
  };

  const startUpload = async (origin: OriginInput) => {
    const picked = pendingPick;
    if (!userId || !picked) {
      return;
    }
    setPendingPick(null);
    const asset = await upload.start(userId, picked, origin);
    if (asset) {
      await finishPiece(asset);
    }
  };

  const retryUpload = async () => {
    const asset = await upload.retry();
    if (asset) {
      await finishPiece(asset);
    }
  };

  const busy = upload.busy || createPiece.isPending;
  const uploadError = upload.status === 'error' ? upload.error : null;
  const errorMessage = pickError ?? uploadError ?? finishError;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Done"
          hitSlop={8}
          style={styles.headerButton}>
          <Feather name="chevron-left" size={22} color={color.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Add images</Text>
        <View style={styles.headerButton} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lede}>
          Choose up to ten images together. You’ll confirm the origin of each before it uploads, and every Piece stays
          private until you place it in a Capsule.
        </Text>

        {busy ? (
          <View style={styles.progressState}>
            <Text style={styles.progressLabel}>
              {upload.status === 'uploading'
                ? `Uploading… ${Math.round(upload.progress * 100)}%`
                : createPiece.isPending
                  ? 'Adding to your library…'
                  : 'Preparing…'}
            </Text>
            <View
              style={styles.progressTrack}
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: 100, now: Math.round(upload.progress * 100) }}>
              <View style={[styles.progressFill, { flex: Math.max(upload.progress, 0.02) }]} />
              <View style={{ flex: 1 - Math.max(upload.progress, 0.02) }} />
            </View>
          </View>
        ) : (
          <Button label={added.length ? 'Choose more images' : 'Choose images'} onPress={pickNext} />
        )}

        {errorMessage ? (
          <View style={styles.errorRow}>
            <Text style={styles.errorText} accessibilityLiveRegion="polite">
              {errorMessage}
            </Text>
            {uploadError ? <Button label="Retry upload" variant="ghost" onPress={retryUpload} /> : null}
            {finishError && orphanAsset ? (
              <Button label="Finish adding" variant="ghost" onPress={() => finishPiece(orphanAsset)} />
            ) : null}
          </View>
        ) : null}

        {recoverable.length > 0 ? (
          <View style={styles.recoverySection}>
            <Text style={styles.recoveryTitle}>Unfinished imports</Text>
            <Text style={styles.recoveryLede}>
              {recoverable.length === 1 ? 'An image was' : 'Some images were'} uploaded but not added to your library.
              Finish adding {recoverable.length === 1 ? 'it' : 'them'}.
            </Text>
            {recoverable.map((asset) => {
              const url = recoverableUrls.data?.get(asset.storage_path) ?? null;
              return (
                <View key={asset.id} style={styles.recoveryRow}>
                  <View style={styles.recoveryTile}>
                    {url ? (
                      <Image source={{ uri: url }} style={styles.recoveryImage} contentFit="cover" transition={150} />
                    ) : (
                      <View style={styles.recoveryImage} />
                    )}
                  </View>
                  <Button label="Finish adding" variant="ghost" onPress={() => finishPiece(asset)} disabled={busy} />
                </View>
              );
            })}
          </View>
        ) : null}

        {added.length > 0 ? (
          <View style={styles.addedSection}>
            <Text style={styles.addedTitle}>
              {added.length} {added.length === 1 ? 'image' : 'images'} added
            </Text>
            <View style={styles.addedGrid}>
              {added.map((asset) => {
                const url = addedUrls.data?.get(asset.storage_path) ?? null;
                return (
                  <View key={asset.id} style={styles.addedTile}>
                    {url ? (
                      <Image source={{ uri: url }} style={styles.addedImage} contentFit="cover" transition={150} />
                    ) : (
                      <View style={styles.addedImage} />
                    )}
                  </View>
                );
              })}
            </View>
            <Button label="Done" variant="secondary" onPress={() => router.back()} />
          </View>
        ) : null}
      </ScrollView>

      <Sheet
        visible={pendingPick != null && !busy}
        onClose={() => {
          setPendingPick(null);
          advanceQueue();
        }}
        title={ORIGIN_QUESTION}>
        <OriginSheet
          imageUri={pendingPick?.uri}
          onCancel={() => {
            setPendingPick(null);
            advanceQueue();
          }}
          onConfirm={startUpload}
          confirmLabel="Upload"
        />
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    paddingHorizontal: screenPadding,
    paddingVertical: space[3],
  },
  headerButton: { padding: space[1], minWidth: 30 },
  headerTitle: { ...type.h2, color: color.textPrimary, flex: 1 },
  content: { padding: screenPadding, gap: space[4] },
  lede: { ...type.body, color: color.textSecondary },
  progressState: { gap: space[2] },
  progressLabel: { ...type.bodySmall, color: color.textSecondary },
  progressTrack: {
    flexDirection: 'row',
    height: 6,
    borderRadius: radius.full,
    backgroundColor: color.surfaceMuted,
    overflow: 'hidden',
  },
  progressFill: { backgroundColor: color.accent, borderRadius: radius.full },
  errorRow: { gap: space[2] },
  errorText: { ...type.bodySmall, color: color.error },
  recoverySection: {
    gap: space[2],
    padding: space[3],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surface,
  },
  recoveryTitle: { ...type.eyebrow, color: color.textSecondary },
  recoveryLede: { ...type.bodySmall, color: color.textSecondary },
  recoveryRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  recoveryTile: {
    width: 48,
    height: 48,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: color.surfaceMuted,
  },
  recoveryImage: { flex: 1, backgroundColor: color.surfaceMuted },
  addedSection: { gap: space[3], marginTop: space[2] },
  addedTitle: { ...type.eyebrow, color: color.textSecondary },
  addedGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  addedTile: {
    width: 72,
    height: 72,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: color.surfaceMuted,
  },
  addedImage: { flex: 1, backgroundColor: color.surfaceMuted },
});
