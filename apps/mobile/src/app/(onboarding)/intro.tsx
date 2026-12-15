import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui';
import { track } from '@/lib/analytics';
import { color, screenPadding, space, type } from '@/theme/tokens';

/** One idea: Veyra is a medium for authoring a public taste world. */
export default function OnboardingIntroScreen() {
  const router = useRouter();

  useEffect(() => {
    track('onboarding_started');
  }, []);

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.body}>
        <Text style={styles.heading} accessibilityRole="header">
          Compose a world that feels unmistakably yours.
        </Text>
        <Text style={styles.subtext}>Gather images as reusable Pieces, then shape them into an authored Capsule.</Text>
        <Text style={styles.subtext}>
          Publish when it is ready. Other people experience the whole composition—not a grid of isolated posts.
        </Text>
      </View>
      <View style={styles.actions}>
        <Button label="Begin your World" onPress={() => router.push('/profile-setup')} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: color.background,
    paddingHorizontal: screenPadding,
  },
  body: {
    flex: 1,
    justifyContent: 'center',
    gap: space[4],
  },
  heading: {
    ...type.display,
    color: color.textPrimary,
  },
  subtext: {
    ...type.body,
    color: color.textSecondary,
  },
  actions: {
    paddingBottom: space[6],
  },
});
