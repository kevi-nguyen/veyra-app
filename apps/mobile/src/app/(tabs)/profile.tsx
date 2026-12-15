import { Feather } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { WorldRenderer } from '@/components/world/WorldRenderer';
import { Button, Sheet, useToast } from '@/components/ui';
import { authErrorMessage, logOut, useAuth } from '@/lib/auth';
import { useOwnWorld, useOwnWorldSettings } from '@/lib/queries/worlds';
import { shareProfile } from '@/lib/share';
import { forceSentryTestError } from '@/lib/sentry';
import { useSignedUrls } from '@/lib/signedUrls';
import { supabase } from '@/lib/supabase';
import { color, screenPadding, space, type } from '@/theme/tokens';

/** The owner-facing World and account controls. */
export default function YouScreen() {
  const { profile } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const world = useOwnWorld(profile?.username ?? undefined);
  const worldSettings = useOwnWorldSettings(profile?.id);
  const paths = useMemo(
    () => [
      ...(world.data?.coverPiece?.asset?.storage_path ? [world.data.coverPiece.asset.storage_path] : []),
      ...(world.data?.capsules.flatMap((capsule) =>
        capsule.pieces.flatMap((piece) => piece.asset?.storage_path ?? []),
      ) ?? []),
    ],
    [world.data],
  );
  const signed = useSignedUrls(paths);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const deleteAccount = async () => {
    setDeleting(true);
    try {
      const { error } = await supabase.functions.invoke('delete-account');
      if (error) throw error;
      await supabase.auth.signOut({ scope: 'local' });
    } catch (error) {
      toast.show(authErrorMessage(error), 'error');
      setDeleting(false);
    }
  };

  const confirmDeleteAccount = () =>
    Alert.alert(
      'Delete your account?',
      'This permanently deletes your World, Capsules, Pieces, drafts, and uploads. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete account', style: 'destructive', onPress: deleteAccount },
      ],
    );

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.topBar}>
        <Text style={styles.topTitle} accessibilityRole="header">
          You
        </Text>
        <View style={styles.topActions}>
          {worldSettings.data?.isPublished && profile?.username ? (
            <>
              <Button
                variant="icon"
                accessibilityLabel="View as visitor"
                onPress={() => router.push(`/world/${profile.username}` as Href)}>
                <Feather name="eye" size={20} color={color.textPrimary} />
              </Button>
              <Button variant="icon" accessibilityLabel="Share World" onPress={() => shareProfile(profile.username!)}>
                <Feather name="share" size={19} color={color.textPrimary} />
              </Button>
            </>
          ) : null}
          <Button variant="icon" accessibilityLabel="Settings" onPress={() => setSettingsOpen(true)}>
            <Feather name="settings" size={22} color={color.textPrimary} />
          </Button>
        </View>
      </View>
      {world.isLoading ? (
        <State loading label="Opening your World…" />
      ) : world.isError || !world.data ? (
        <State label="Couldn’t open your World." retry={() => world.refetch()} />
      ) : (
        <ScrollView>
          <WorldRenderer
            world={world.data}
            urls={signed.data ?? new Map()}
            onOpenCapsule={(slug) => router.push(`/world/${profile!.username}/capsules/${slug}` as Href)}
          />
        </ScrollView>
      )}
      <Sheet visible={settingsOpen} onClose={() => setSettingsOpen(false)} title="Settings">
        <View style={styles.sheetActions}>
          <Button
            label="World settings"
            variant="secondary"
            onPress={() => {
              setSettingsOpen(false);
              router.push('/studio/world-settings' as Href);
            }}
          />
          <Button
            label="Edit profile"
            variant="secondary"
            onPress={() => {
              setSettingsOpen(false);
              router.push('/profile/edit');
            }}
          />
          <Button
            label="Log out"
            variant="secondary"
            onPress={() => {
              setSettingsOpen(false);
              logOut();
            }}
          />
          <Button label="Delete account" variant="ghost" loading={deleting} onPress={confirmDeleteAccount} />
          {__DEV__ ? <Button label="Send test error to Sentry" variant="ghost" onPress={forceSentryTestError} /> : null}
        </View>
      </Sheet>
    </SafeAreaView>
  );
}

function State({ label, loading, retry }: { label: string; loading?: boolean; retry?: () => void }) {
  return (
    <View style={styles.centered}>
      {loading ? <ActivityIndicator color={color.accent} /> : null}
      <Text style={styles.errorText}>{label}</Text>
      {retry ? <Button label="Try again" variant="secondary" onPress={retry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: screenPadding,
    paddingRight: space[2],
    paddingVertical: space[1],
  },
  topTitle: { ...type.h3, color: color.textPrimary },
  topActions: { flexDirection: 'row', alignItems: 'center' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[4], padding: screenPadding },
  errorText: { ...type.body, color: color.textSecondary, textAlign: 'center' },
  sheetActions: { gap: space[3] },
});
