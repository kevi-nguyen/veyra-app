import { Feather } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useDrafts } from '@/lib/queries/compositions';
import { useAuth } from '@/lib/auth';
import { useWorldRecognition } from '@/lib/queries/worldDiscovery';
import { color, radius, screenPadding, space, type } from '@/theme/tokens';

/** Studio entrance for the Piece library and Capsule drafts. */
export default function StudioHome() {
  const router = useRouter();
  const { session } = useAuth();
  const drafts = useDrafts();
  const recognition = useWorldRecognition(session?.user.id);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>STUDIO</Text>
        <Text style={styles.title} accessibilityRole="header">
          Your Studio
        </Text>
        <Text style={styles.subtitle}>The private space where your Pieces live and your Capsules take shape.</Text>

        <View style={styles.cards}>
          <StudioEntry
            icon="grid"
            title="Piece library"
            subtitle="Your reusable images, kept private until you place them."
            onPress={() => router.push('/studio/library' as Href)}
          />
          <StudioEntry
            icon="feather"
            title="New draft"
            subtitle="Name a Capsule and start it."
            onPress={() => router.push('/studio/new-draft' as Href)}
          />
          <StudioEntry
            icon="globe"
            title="World settings"
            subtitle="Name the public world that holds your Capsules."
            onPress={() => router.push('/studio/world-settings' as Href)}
          />
          <StudioEntry
            icon="list"
            title="Published Capsules"
            subtitle="Choose the order visitors experience your World."
            onPress={() => router.push('/studio/order' as Href)}
          />
        </View>

        <View style={styles.recognition}>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            Recognition
          </Text>
          <Text style={styles.recognitionIntro}>Private signals that your World reached someone.</Text>
          {recognition.isLoading ? <Text style={styles.cardSubtitle}>Opening activity…</Text> : null}
          {recognition.data?.length === 0 ? (
            <Text style={styles.cardSubtitle}>Follows and quiet appreciation will appear here.</Text>
          ) : null}
          {recognition.data?.slice(0, 6).map((event, index) => (
            <View key={`${event.type}-${event.occurredAt}-${index}`} style={styles.activityRow}>
              <View style={styles.activityMark}>
                <Feather name={event.type === 'follow' ? 'user-plus' : 'heart'} size={15} color={color.accent} />
              </View>
              <Text style={styles.activityText}>
                {event.actorUsername ? `@${event.actorUsername}` : 'Someone'}{' '}
                {event.type === 'follow'
                  ? 'followed your World.'
                  : `appreciated ${event.capsuleTitle ? `“${event.capsuleTitle}”` : 'a Capsule'}.`}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.drafts}>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            Private drafts
          </Text>
          {drafts.isLoading ? <Text style={styles.cardSubtitle}>Loading drafts…</Text> : null}
          {drafts.isError ? <Text style={styles.cardSubtitle}>Couldn’t load drafts.</Text> : null}
          {drafts.data?.length === 0 ? (
            <Text style={styles.cardSubtitle}>Your first Capsule will appear here.</Text>
          ) : null}
          {drafts.data?.map((draft) => (
            <Pressable
              key={draft.id}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${draft.title}`}
              onPress={() => router.push(`/studio/edit/${draft.id}` as Href)}
              style={({ pressed }) => [styles.draftRow, pressed && styles.cardPressed]}>
              <View style={styles.draftMark}>
                <Feather name="feather" size={16} color={color.accent} />
              </View>
              <View style={styles.cardText}>
                <Text style={styles.cardTitle}>{draft.title}</Text>
                <Text style={styles.cardSubtitle}>
                  {draft.pieceCount} {draft.pieceCount === 1 ? 'Piece' : 'Pieces'} ·{' '}
                  {draft.isPublished ? 'Live + private draft' : 'Private'}
                </Text>
              </View>
              <Feather name="chevron-right" size={18} color={color.textSecondary} />
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function StudioEntry({
  icon,
  title,
  subtitle,
  onPress,
  disabled,
  hint,
}: {
  icon: keyof typeof Feather.glyphMap;
  title: string;
  subtitle: string;
  onPress?: () => void;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        styles.card,
        disabled && styles.cardDisabled,
        pressed && !disabled && styles.cardPressed,
      ]}>
      <View style={styles.cardIcon}>
        <Feather name={icon} size={20} color={color.accent} />
      </View>
      <View style={styles.cardText}>
        <Text style={styles.cardTitle}>{title}</Text>
        <Text style={styles.cardSubtitle}>{hint ?? subtitle}</Text>
      </View>
      {!disabled && <Feather name="chevron-right" size={20} color={color.textSecondary} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background },
  content: { padding: screenPadding, gap: space[2] },
  eyebrow: { ...type.eyebrow, color: color.accent },
  title: { ...type.h1, color: color.textPrimary },
  subtitle: { ...type.body, color: color.textSecondary, marginTop: space[1] },
  cards: { marginTop: space[6], gap: space[3] },
  drafts: { marginTop: space[8], gap: space[3] },
  recognition: { marginTop: space[8], gap: space[3] },
  recognitionIntro: { ...type.bodySmall, color: color.textSecondary },
  activityRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  activityMark: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: color.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityText: { ...type.bodySmall, color: color.textPrimary, flex: 1 },
  sectionTitle: { ...type.h2, color: color.textPrimary },
  draftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingVertical: space[3],
    borderBottomWidth: 1,
    borderBottomColor: color.border,
  },
  draftMark: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: color.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    padding: space[4],
    backgroundColor: color.surface,
    borderColor: color.border,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  cardDisabled: { opacity: 0.55 },
  cardPressed: { backgroundColor: color.surfaceMuted },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.surfaceMuted,
  },
  cardText: { flex: 1, gap: space[1] },
  cardTitle: { ...type.h2, color: color.textPrimary },
  cardSubtitle: { ...type.bodySmall, color: color.textSecondary },
});
