import { Feather } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { WorldEntrance as WorldEntranceData, WorldSearchResult } from '@/lib/queries/worldDiscovery';
import { color, radius, space, type } from '@/theme/tokens';

export function WorldEntrance({
  entrance,
  imageUrl,
  onPress,
}: {
  entrance: WorldEntranceData;
  imageUrl?: string | null;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Enter ${entrance.worldTitle} by @${entrance.username}`}
      onPress={onPress}
      style={({ pressed }) => [styles.entrance, pressed && styles.pressed]}>
      <View style={styles.imageFrame}>
        {imageUrl ? (
          <Image source={{ uri: imageUrl }} style={styles.image} contentFit="cover" transition={160} />
        ) : (
          <View style={styles.imageFallback}>
            <Text style={styles.fallbackMark}>{entrance.worldTitle.slice(0, 1).toUpperCase()}</Text>
          </View>
        )}
        <View style={styles.reasonPill}>
          <Text numberOfLines={1} style={styles.reasonText}>
            {entrance.reason}
          </Text>
        </View>
      </View>
      <Text style={styles.handle}>@{entrance.username}</Text>
      <Text numberOfLines={2} style={styles.title}>
        {entrance.worldTitle}
      </Text>
      <Text numberOfLines={1} style={styles.capsule}>
        Opening: {entrance.capsuleTitle}
      </Text>
    </Pressable>
  );
}

export function WorldSearchRow({ result, onPress }: { result: WorldSearchResult; onPress: () => void }) {
  const isCapsule = result.resultType === 'capsule';
  const label = isCapsule
    ? `Open ${result.capsuleTitle} by @${result.username}`
    : `Enter ${result.worldTitle} by @${result.username}`;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.searchRow, pressed && styles.pressed]}>
      <View style={styles.avatarFallback}>
        <Text style={styles.avatarMark}>{result.worldTitle.slice(0, 1).toUpperCase()}</Text>
      </View>
      <View style={styles.searchText}>
        <Text style={styles.searchTitle}>{isCapsule ? result.capsuleTitle : result.worldTitle}</Text>
        <Text style={styles.handle}>
          {isCapsule ? `${result.worldTitle} · @${result.username}` : `@${result.username}`}
        </Text>
        {!isCapsule && result.manifesto ? (
          <Text numberOfLines={1} style={styles.searchManifesto}>
            {result.manifesto}
          </Text>
        ) : null}
      </View>
      <Feather name="arrow-up-right" size={18} color={color.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  entrance: { width: 268, gap: space[1] },
  pressed: { opacity: 0.7 },
  imageFrame: {
    height: 340,
    marginBottom: space[2],
    overflow: 'hidden',
    borderRadius: radius.sm,
    backgroundColor: color.surfaceMuted,
  },
  image: { width: '100%', height: '100%' },
  imageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: color.accentDark },
  fallbackMark: { fontFamily: 'Fraunces_600SemiBold', fontSize: 82, color: color.accentSoft },
  reasonPill: {
    position: 'absolute',
    left: space[3],
    right: space[3],
    bottom: space[3],
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(33,30,26,0.82)',
    borderRadius: radius.full,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  reasonText: { ...type.caption, color: color.white, fontWeight: '600' },
  handle: { ...type.caption, color: color.textMuted },
  title: { ...type.serifTitle, color: color.textPrimary },
  capsule: { ...type.bodySmall, color: color.textSecondary },
  searchRow: {
    minHeight: 82,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingVertical: space[3],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.border,
  },
  avatarFallback: {
    width: 52,
    height: 52,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.accentDark,
  },
  avatarMark: { ...type.h3, color: color.white, fontFamily: 'Fraunces_600SemiBold' },
  searchText: { flex: 1 },
  searchTitle: { ...type.h3, color: color.textPrimary },
  searchManifesto: { ...type.caption, color: color.textSecondary, marginTop: space[1] },
});
