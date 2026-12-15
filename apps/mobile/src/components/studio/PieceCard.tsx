import { Feather } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ProvenanceBadge } from '@/components/ProvenanceBadge';
import type { Piece } from '@/lib/queries/pieces';
import { color, radius, space, type } from '@/theme/tokens';

type PieceCardProps = {
  piece: Piece;
  /** Signed thumbnail URL; null while loading or if unreadable. */
  url: string | null;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
};

/** Signed Piece thumbnail with accessible provenance. */
export function PieceCard({ piece, url, onPress, onLongPress, accessibilityLabel }: PieceCardProps) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="imagebutton"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}>
      {url ? (
        <Image source={{ uri: url }} style={styles.image} contentFit="cover" transition={150} />
      ) : (
        <View style={[styles.image, styles.placeholder]}>
          <Feather name="image" size={20} color={color.textSecondary} />
        </View>
      )}
      {piece.asset ? (
        <ProvenanceBadge asset={piece.asset} compact style={styles.badge} />
      ) : (
        <Text style={styles.missing}>No image</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: color.surfaceMuted,
  },
  tilePressed: { opacity: 0.75 },
  image: { flex: 1, backgroundColor: color.surfaceMuted },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', left: space[1], bottom: space[1], maxWidth: '90%' },
  missing: {
    position: 'absolute',
    left: space[1],
    bottom: space[1],
    ...type.caption,
    color: color.textSecondary,
  },
});
