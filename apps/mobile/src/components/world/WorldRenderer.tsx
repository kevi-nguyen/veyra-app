import { Feather } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CapsuleRenderer } from '@/components/studio/CapsuleRenderer';
import type { PublicWorld } from '@/lib/queries/worlds';
import { STUDIO_THEMES } from '@/studio/themes';

export function WorldRenderer({
  world,
  urls,
  onOpenCapsule,
}: {
  world: PublicWorld;
  urls: Map<string, string | null>;
  onOpenCapsule?: (slug: string) => void;
}) {
  const theme = STUDIO_THEMES[world.themeKey] ?? STUDIO_THEMES.monograph;
  const worldBackground = world.backgroundColor ?? theme.background;
  const worldText = world.textColor ?? theme.text;
  const worldAccent = world.accentColor ?? theme.accent;
  const displayFont = world.displayTypeKey === 'modern' ? undefined : theme.display;
  const bodyFont = world.bodyTypeKey === 'serif' ? theme.display : undefined;
  const coverPath = world.coverPiece?.asset?.storage_path;
  const coverUrl = coverPath ? urls.get(coverPath) : null;
  return (
    <View style={{ backgroundColor: worldBackground }}>
      <View style={[styles.cover, { backgroundColor: theme.text }]}>
        {coverUrl ? (
          <Image
            source={{ uri: coverUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={world.transitionStyle === 'none' ? 0 : 180}
          />
        ) : null}
        {coverUrl ? <View style={[StyleSheet.absoluteFill, styles.coverScrim]} /> : null}
        <Text style={styles.handle}>@{world.username}</Text>
        <Text accessibilityRole="header" style={[styles.worldTitle, { fontFamily: displayFont }]}>
          {world.worldTitle}
        </Text>
        {world.manifesto ? <Text style={[styles.manifesto, { fontFamily: bodyFont }]}>{world.manifesto}</Text> : null}
        <Feather name="arrow-down" size={18} color="rgba(255,255,255,0.72)" />
      </View>
      {world.capsules.map((capsule) => (
        <View
          key={capsule.id}
          style={[
            styles.chapter,
            capsule.presentationVariant === 'divider' && { borderTopWidth: 6, borderTopColor: worldAccent },
            capsule.presentationVariant === 'immersive' && styles.immersiveChapter,
          ]}>
          <CapsuleRenderer doc={capsule.doc} pieces={capsule.pieces} urls={urls} mode="public" />
          {onOpenCapsule ? (
            <Pressable
              accessibilityRole="link"
              onPress={() => onOpenCapsule(capsule.slug)}
              style={[styles.open, { borderColor: worldAccent }]}>
              <Text style={[styles.openText, { color: worldText }]}>Open this Capsule</Text>
              <Feather name="arrow-up-right" size={16} color={worldText} />
            </Pressable>
          ) : null}
        </View>
      ))}
      <View style={[styles.index, { borderTopColor: worldAccent }]}>
        <Text style={[styles.indexTitle, { color: worldText, fontFamily: displayFont }]}>World index</Text>
        <Text style={[styles.indexBody, { color: worldText, fontFamily: bodyFont }]}>
          {world.displayName || `@${world.username}`} · {world.capsules.length}{' '}
          {world.capsules.length === 1 ? 'Capsule' : 'Capsules'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { minHeight: 520, paddingHorizontal: 26, paddingVertical: 44, justifyContent: 'flex-end', gap: 14 },
  coverScrim: { backgroundColor: 'rgba(12,10,8,0.42)' },
  handle: { color: 'rgba(255,255,255,0.74)', fontSize: 13, fontWeight: '700', letterSpacing: 1.2 },
  worldTitle: { color: '#FFF', fontSize: 52, lineHeight: 55 },
  manifesto: { color: 'rgba(255,255,255,0.82)', fontSize: 17, lineHeight: 25, maxWidth: 340 },
  chapter: { paddingBottom: 36 },
  immersiveChapter: { paddingBottom: 0 },
  open: {
    marginHorizontal: 20,
    marginTop: 26,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  openText: { fontSize: 14, fontWeight: '700' },
  index: { margin: 24, paddingVertical: 30, borderTopWidth: StyleSheet.hairlineWidth, gap: 6 },
  indexTitle: { fontSize: 28 },
  indexBody: { fontSize: 14 },
});
