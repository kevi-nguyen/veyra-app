import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { WorldRenderer } from '@/components/world/WorldRenderer';
import { ReportSheet } from '@/components/ReportSheet';
import { Button, Sheet } from '@/components/ui';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { usePublicWorld } from '@/lib/queries/worlds';
import { useBlock } from '@/lib/queries/blocks';
import { useUserFollow } from '@/lib/queries/social';
import { shareProfile } from '@/lib/share';
import { useSignedUrls } from '@/lib/signedUrls';
import { color, screenPadding, space, type } from '@/theme/tokens';

export default function PublicWorldScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const { session } = useAuth();
  const router = useRouter();
  const query = usePublicWorld(username);
  const paths = useMemo(
    () => [
      ...(query.data?.coverPiece?.asset?.storage_path ? [query.data.coverPiece.asset.storage_path] : []),
      ...(query.data?.capsules.flatMap((capsule) =>
        capsule.pieces.flatMap((piece) => piece.asset?.storage_path ?? []),
      ) ?? []),
    ],
    [query.data],
  );
  const signed = useSignedUrls(paths);
  const follow = useUserFollow(session?.user.id, query.data?.id);
  const block = useBlock(session?.user.id, query.data?.id);
  const [moreOpen, setMoreOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const depthBuckets = useRef(new Set<number>());
  const trackDepth = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const ratio = Math.min(1, (contentOffset.y + layoutMeasurement.height) / Math.max(1, contentSize.height));
    const bucket = ratio >= 0.98 ? 100 : ratio >= 0.5 ? 50 : 0;
    if (bucket && !depthBuckets.current.has(bucket)) {
      depthBuckets.current.add(bucket);
      track('capsule_depth_reached', { bucket });
    }
  };

  useEffect(() => {
    if (query.data) track('public_world_viewed', { capsule_count: query.data.capsules.length });
  }, [query.data]);

  if (query.isLoading) return <State label="Opening this World…" loading />;
  if (query.isError) return <State label="This World couldn’t be opened." />;
  if (!query.data) return <State label="This World isn’t public." />;
  const world = query.data;
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.bar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={styles.icon}>
          <Feather name="chevron-left" size={22} color={color.textPrimary} />
        </Pressable>
        <Text style={styles.barTitle}>@{world.username}</Text>
        <View style={styles.barActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Share World"
            onPress={() => shareProfile(world.username)}
            style={styles.icon}>
            <Feather name="share" size={19} color={color.textPrimary} />
          </Pressable>
          {session && session.user.id !== world.id ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="More actions"
              onPress={() => setMoreOpen(true)}
              style={styles.icon}>
              <Feather name="more-horizontal" size={21} color={color.textPrimary} />
            </Pressable>
          ) : null}
        </View>
      </View>
      {session && session.user.id !== world.id ? (
        <View style={styles.socialBar}>
          <Text style={styles.socialCopy}>Return when this World opens something new.</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: follow.data, busy: follow.mutating }}
            disabled={follow.mutating}
            onPress={follow.toggle}
            style={({ pressed }) => [
              styles.followButton,
              follow.data && styles.followingButton,
              pressed && styles.pressed,
            ]}>
            <Text style={[styles.followText, follow.data && styles.followingText]}>
              {follow.data ? 'Following' : 'Follow World'}
            </Text>
          </Pressable>
        </View>
      ) : null}
      <ScrollView onScroll={trackDepth} scrollEventThrottle={200}>
        <WorldRenderer
          world={world}
          urls={signed.data ?? new Map()}
          onOpenCapsule={(slug) => router.push(`/world/${world.username}/capsules/${slug}` as Href)}
        />
      </ScrollView>
      <Sheet visible={moreOpen} onClose={() => setMoreOpen(false)} title={`@${world.username}`}>
        <View style={styles.sheetActions}>
          <Button
            label="Report this World"
            variant="secondary"
            onPress={() => {
              setMoreOpen(false);
              setReportOpen(true);
            }}
          />
          <Button
            label={block.data ? 'Unblock this World' : 'Block this World'}
            variant="ghost"
            loading={block.mutating}
            onPress={() => {
              setMoreOpen(false);
              if (block.data) {
                block.toggle();
                return;
              }
              Alert.alert('Block this World?', 'You will no longer see each other in Worlds or search.', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Block',
                  style: 'destructive',
                  onPress: () => {
                    block.toggle();
                    router.back();
                  },
                },
              ]);
            }}
          />
        </View>
      </Sheet>
      {session ? (
        <ReportSheet
          visible={reportOpen}
          onClose={() => setReportOpen(false)}
          reporterId={session.user.id}
          targetType="user"
          targetId={world.id}
        />
      ) : null}
    </SafeAreaView>
  );
}

function State({ label, loading }: { label: string; loading?: boolean }) {
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.state}>
        {loading ? <ActivityIndicator color={color.accent} /> : null}
        <Text style={styles.stateText}>{label}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background },
  bar: {
    height: 52,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.border,
  },
  icon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  barTitle: { ...type.button, flex: 1, textAlign: 'center', color: color.textPrimary },
  barActions: { flexDirection: 'row' },
  socialBar: {
    minHeight: 58,
    paddingHorizontal: screenPadding,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    backgroundColor: color.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.border,
  },
  socialCopy: { ...type.caption, color: color.textSecondary, flex: 1 },
  followButton: { backgroundColor: color.accent, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  followingButton: { backgroundColor: color.surfaceMuted },
  followText: { ...type.caption, color: color.white, fontWeight: '700' },
  followingText: { color: color.textPrimary },
  pressed: { opacity: 0.7 },
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[3], padding: screenPadding },
  stateText: { ...type.body, color: color.textSecondary, textAlign: 'center' },
  sheetActions: { gap: space[3] },
});
