import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/profile/Avatar';
import { Button } from '@/components/ui';
import { pickImageFromLibrary, uploadAvatar, uploadErrorMessage, type PickedImage } from '@/lib/upload';
import { color, radius, space, type } from '@/theme/tokens';

const AVATAR_SIZE = 72;

type AvatarEditorProps = {
  userId: string;
  /** Name for the initials fallback. */
  name: string;
  /** Current profiles.avatar_path (replaced object gets cleaned up). */
  currentPath: string | null;
  /** Fires after the new path is committed to the profile row. */
  onUploaded: (path: string) => void;
  /** Lets parents disable their own submit while the avatar is in flight. */
  onBusyChange?: (busy: boolean) => void;
};

/** Shared avatar picker with retry-safe local state. */
export function AvatarEditor({ userId, name, currentPath, onUploaded, onBusyChange }: AvatarEditorProps) {
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  /** The last picked image, kept until its upload succeeds so retry works. */
  const [picked, setPicked] = useState<PickedImage | null>(null);

  const setBusyState = (value: boolean) => {
    setBusy(value);
    onBusyChange?.(value);
  };

  const runUpload = async (image: PickedImage) => {
    if (busy) {
      return;
    }
    setBusyState(true);
    setError(null);
    setProgress(0);
    try {
      const path = await uploadAvatar(userId, image, currentPath, setProgress);
      setPicked(null);
      onUploaded(path);
    } catch (caught) {
      setError(uploadErrorMessage(caught));
    } finally {
      setBusyState(false);
    }
  };

  const pick = async () => {
    if (busy) {
      return;
    }
    setError(null);
    let image: PickedImage | null = null;
    try {
      image = await pickImageFromLibrary({ squareCrop: true });
    } catch (caught) {
      setError(uploadErrorMessage(caught));
      return;
    }
    if (!image) {
      return;
    }
    setPicked(image);
    setPreview(image.uri);
    await runUpload(image);
  };

  const hasPhoto = preview != null || currentPath != null;

  return (
    <View>
      <View style={styles.row}>
        {preview ? (
          <Image
            source={{ uri: preview }}
            style={styles.preview}
            contentFit="cover"
            accessibilityLabel={`Avatar for ${name}`}
          />
        ) : (
          <Avatar name={name} avatarPath={currentPath} size={AVATAR_SIZE} />
        )}
        <View style={styles.controls}>
          <Button
            label={busy ? `Uploading… ${Math.round(progress * 100)}%` : hasPhoto ? 'Change photo' : 'Add photo'}
            variant="ghost"
            onPress={pick}
            disabled={busy}
          />
        </View>
      </View>
      {error ? (
        <View style={styles.errorBlock}>
          <Text style={styles.errorText} accessibilityLiveRegion="polite">
            {error}
          </Text>
          {picked ? <Button label="Try again" variant="ghost" onPress={() => runUpload(picked)} /> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
  },
  preview: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: radius.full,
    backgroundColor: color.surfaceMuted,
  },
  controls: {
    flexShrink: 1,
    alignItems: 'flex-start',
  },
  errorBlock: {
    marginTop: space[2],
    gap: space[1],
  },
  errorText: {
    ...type.bodySmall,
    color: color.error,
  },
});
