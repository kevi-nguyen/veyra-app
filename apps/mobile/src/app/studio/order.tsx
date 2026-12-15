import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, useToast } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  type PublishedCapsule,
  useOwnWorld,
  useReorderProfileCapsules,
  useSaveCapsulePresentations,
} from '@/lib/queries/worlds';
import { color, radius, screenPadding, space, type } from '@/theme/tokens';

export default function CapsuleOrderScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const world = useOwnWorld(profile?.username ?? undefined);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.bar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={styles.icon}>
          <Feather name="chevron-left" size={23} color={color.textPrimary} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.barTitle}>
          Published Capsules
        </Text>
        <View style={styles.icon} />
      </View>
      {world.isLoading ? (
        <View style={styles.state}>
          <ActivityIndicator color={color.accent} />
        </View>
      ) : world.isError || !world.data ? (
        <View style={styles.state}>
          <Text accessibilityRole="alert" style={styles.error}>
            Couldn’t open your published Capsules.
          </Text>
        </View>
      ) : (
        <OrderForm key={world.data.capsules.map((capsule) => capsule.id).join(':')} initial={world.data.capsules} />
      )}
    </SafeAreaView>
  );
}

function OrderForm({ initial }: { initial: PublishedCapsule[] }) {
  const router = useRouter();
  const toast = useToast();
  const reorder = useReorderProfileCapsules();
  const savePresentations = useSaveCapsulePresentations();
  const [capsules, setCapsules] = useState(initial);

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= capsules.length) return;
    setCapsules((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const save = async () => {
    try {
      await reorder.mutateAsync(capsules.map((capsule) => capsule.id));
      await savePresentations.mutateAsync(capsules);
      toast.show('Your World order is live.', 'success');
      router.back();
    } catch {
      toast.show('Couldn’t update the order. Try again.', 'error');
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>Set the rhythm of your World.</Text>
      <Text style={styles.lede}>Move every live Capsule into the order visitors should experience it.</Text>
      {capsules.length === 0 ? <Text style={styles.empty}>Publish a Capsule before arranging your World.</Text> : null}
      <View style={styles.list}>
        {capsules.map((capsule, index) => (
          <View key={capsule.id} style={styles.row}>
            <Text style={styles.position}>{index + 1}</Text>
            <View style={styles.copy}>
              <Text style={styles.capsuleTitle}>{capsule.doc.title}</Text>
              <Text style={styles.meta}>Published Capsule</Text>
              <View style={styles.variants}>
                {(['standard', 'divider', 'immersive'] as const).map((variant) => (
                  <Pressable
                    key={variant}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: capsule.presentationVariant === variant }}
                    onPress={() =>
                      setCapsules((current) =>
                        current.map((item) =>
                          item.id === capsule.id ? { ...item, presentationVariant: variant } : item,
                        ),
                      )
                    }
                    style={[styles.variant, capsule.presentationVariant === variant && styles.variantActive]}>
                    <Text
                      style={[styles.variantText, capsule.presentationVariant === variant && styles.variantTextActive]}>
                      {variant}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Move ${capsule.doc.title} earlier`}
              accessibilityState={{ disabled: index === 0 }}
              disabled={index === 0}
              onPress={() => move(index, -1)}
              style={[styles.move, index === 0 && styles.disabled]}>
              <Feather name="arrow-up" size={18} color={color.textPrimary} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Move ${capsule.doc.title} later`}
              accessibilityState={{ disabled: index === capsules.length - 1 }}
              disabled={index === capsules.length - 1}
              onPress={() => move(index, 1)}
              style={[styles.move, index === capsules.length - 1 && styles.disabled]}>
              <Feather name="arrow-down" size={18} color={color.textPrimary} />
            </Pressable>
          </View>
        ))}
      </View>
      {capsules.length > 0 ? (
        <Button
          label="Save World arrangement"
          onPress={() => void save()}
          loading={reorder.isPending || savePresentations.isPending}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background },
  bar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.border,
  },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  barTitle: { ...type.button, flex: 1, textAlign: 'center', color: color.textPrimary },
  content: { padding: screenPadding, paddingBottom: space[12], gap: space[4] },
  title: { ...type.h1, color: color.textPrimary },
  lede: { ...type.body, color: color.textSecondary },
  list: { gap: space[2], marginVertical: space[3] },
  row: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.border,
  },
  position: { ...type.eyebrow, color: color.accent, width: 24 },
  copy: { flex: 1 },
  capsuleTitle: { ...type.h3, color: color.textPrimary },
  meta: { ...type.caption, color: color.textMuted },
  variants: { flexDirection: 'row', flexWrap: 'wrap', gap: space[1], marginTop: space[2] },
  variant: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: color.border,
  },
  variantActive: { backgroundColor: color.accent, borderColor: color.accent },
  variantText: { ...type.caption, color: color.textSecondary, textTransform: 'capitalize' },
  variantTextActive: { color: color.white },
  move: {
    width: 42,
    height: 42,
    borderRadius: radius.full,
    backgroundColor: color.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.28 },
  empty: { ...type.body, color: color.textSecondary, paddingVertical: space[6] },
  error: { ...type.bodySmall, color: color.error },
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: screenPadding },
});
