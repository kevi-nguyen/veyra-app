import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CapsuleRenderer } from '@/components/studio/CapsuleRenderer';
import { ReportSheet } from '@/components/ReportSheet';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { useCapsuleAppreciation } from '@/lib/queries/worldDiscovery';
import { usePublicWorld } from '@/lib/queries/worlds';
import { shareCapsule } from '@/lib/share';
import { useSignedUrls } from '@/lib/signedUrls';
import { color, screenPadding, space, type } from '@/theme/tokens';

export default function PublicCapsuleScreen() {
  const { username, slug } = useLocalSearchParams<{ username: string; slug: string }>();
  const { session } = useAuth();
  const router = useRouter();
  const world = usePublicWorld(username);
  const capsule = world.data?.capsules.find((item) => item.slug === slug);
  const paths = useMemo(() => capsule?.pieces.flatMap((piece) => piece.asset?.storage_path ?? []) ?? [], [capsule]);
  const signed = useSignedUrls(paths);
  const appreciation = useCapsuleAppreciation(session?.user.id, capsule?.id);
  const [reportTarget, setReportTarget] = useState<{ type: 'capsule' | 'piece'; id: string } | null>(null);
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
    if (capsule) track('public_capsule_viewed', { theme_key: capsule.doc.themeKey });
  }, [capsule]);

  if (world.isLoading) return <State label="Opening this Capsule…" loading />;
  if (world.isError || !capsule || !world.data) return <State label="This Capsule isn’t public." />;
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
        <Text numberOfLines={1} style={styles.barTitle}>
          {capsule.doc.title}
        </Text>
        <View style={styles.barActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Share Capsule"
            onPress={() => shareCapsule(world.data!.username, capsule.slug, capsule.doc.title)}
            style={styles.icon}>
            <Feather name="share" size={19} color={color.textPrimary} />
          </Pressable>
          {session && session.user.id !== world.data.id ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Report Capsule"
              onPress={() => setReportTarget({ type: 'capsule', id: capsule.id })}
              style={styles.icon}>
              <Feather name="more-horizontal" size={21} color={color.textPrimary} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <ScrollView onScroll={trackDepth} scrollEventThrottle={200}>
        <CapsuleRenderer
          doc={capsule.doc}
          pieces={capsule.pieces}
          urls={signed.data ?? new Map()}
          mode="public"
          onReportPiece={
            session && session.user.id !== world.data.id
              ? (pieceId) => setReportTarget({ type: 'piece', id: pieceId })
              : undefined
          }
        />
        {session && session.user.id !== world.data.id ? (
          <View style={styles.appreciation}>
            <Text style={styles.appreciationEyebrow}>QUIET RECOGNITION</Text>
            <Text style={styles.appreciationTitle}>Did this Capsule stay with you?</Text>
            <Text style={styles.appreciationBody}>
              Appreciation is private to the creator. No public count is shown.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: appreciation.data, busy: appreciation.mutating }}
              disabled={appreciation.mutating}
              onPress={appreciation.toggle}
              style={({ pressed }) => [
                styles.appreciationButton,
                appreciation.data && styles.appreciatedButton,
                pressed && styles.pressed,
              ]}>
              <Feather name={appreciation.data ? 'check' : 'heart'} size={17} color={color.textPrimary} />
              <Text style={styles.appreciationButtonText}>
                {appreciation.data ? 'Appreciated' : 'This stayed with me'}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
      {session ? (
        <ReportSheet
          visible={reportTarget != null}
          onClose={() => setReportTarget(null)}
          reporterId={session.user.id}
          targetType={reportTarget?.type ?? 'capsule'}
          targetId={reportTarget?.id ?? capsule.id}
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
  appreciation: {
    margin: screenPadding,
    paddingVertical: space[8],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.border,
    gap: space[2],
  },
  appreciationEyebrow: { ...type.eyebrow, color: color.textMuted },
  appreciationTitle: { ...type.h2, color: color.textPrimary },
  appreciationBody: { ...type.bodySmall, color: color.textSecondary, maxWidth: 330 },
  appreciationButton: {
    minHeight: 48,
    marginTop: space[3],
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    paddingHorizontal: space[4],
    borderWidth: 1,
    borderColor: color.border,
    borderRadius: 999,
    backgroundColor: color.surface,
  },
  appreciatedButton: { backgroundColor: color.accentSoft, borderColor: color.accentSoft },
  appreciationButtonText: { ...type.button, color: color.textPrimary },
  pressed: { opacity: 0.7 },
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[3], padding: screenPadding },
  stateText: { ...type.body, color: color.textSecondary, textAlign: 'center' },
});
