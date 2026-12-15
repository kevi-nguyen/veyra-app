import { Feather } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Input } from '@/components/ui';
import { useCreateDraftCapsule } from '@/lib/queries/pieces';
import { color, screenPadding, space, type } from '@/theme/tokens';

/** Title CHECK on capsule_revisions is 1..120 chars. */
const MAX_TITLE = 120;

/** Start a private Capsule and open its editor. */
export default function NewDraft() {
  const router = useRouter();
  const createDraft = useCreateDraftCapsule();
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    const trimmed = title.trim();
    if (!trimmed || createDraft.isPending) {
      return;
    }
    setError(null);
    try {
      const capsuleId = await createDraft.mutateAsync({ title: trimmed });
      router.replace(`/studio/edit/${capsuleId}` as Href);
    } catch {
      setError('Could not start the draft. Check your connection and try again.');
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={8}
          style={styles.headerButton}>
          <Feather name="chevron-left" size={22} color={color.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>New draft</Text>
        <View style={styles.headerButton} />
      </View>

      <View style={styles.form}>
        <Text style={styles.lede}>Give your Capsule a name. You can refine it while you compose.</Text>
        <Input
          label="Capsule title"
          value={title}
          onChangeText={setTitle}
          placeholder="Lisbon Away Day"
          maxLength={MAX_TITLE}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={start}
          error={error ?? undefined}
        />
        <Button
          label="Start draft"
          onPress={start}
          loading={createDraft.isPending}
          disabled={title.trim().length === 0}
        />
      </View>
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
  form: { padding: screenPadding, gap: space[4] },
  lede: { ...type.body, color: color.textSecondary },
});
