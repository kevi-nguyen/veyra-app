import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { useSignedUrl } from '@/lib/signedUrls';
import { color } from '@/theme/tokens';

type AvatarProps = {
  /** Name the initials come from (display name, falling back to username). */
  name: string;
  /** Storage object name from profiles.avatar_path; rendered via signed URL. */
  avatarPath?: string | null;
  size?: number;
};

/** Signed avatar image with an initials fallback. */
export function Avatar({ name, avatarPath, size = 84 }: AvatarProps) {
  const { data: url } = useSignedUrl(avatarPath);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');

  return (
    <View
      accessibilityLabel={`Avatar for ${name}`}
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.initials, { fontSize: Math.round(size * 0.36) }]} allowFontScaling={false}>
        {initials || '?'}
      </Text>
      {url ? <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    backgroundColor: color.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  initials: {
    color: color.accentDark,
    fontWeight: '600',
  },
});
