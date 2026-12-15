import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui';
import { color, screenPadding, space, type } from '@/theme/tokens';

export default function WelcomeScreen() {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.brand}>
        <Text style={styles.wordmark} accessibilityRole="header">
          Veyra
        </Text>
        <Text style={styles.tagline}>A profile for your taste.</Text>
      </View>
      <View style={styles.actions}>
        <Button label="Create account" onPress={() => router.push('/sign-up')} />
        <Button label="Log in" variant="secondary" onPress={() => router.push('/log-in')} />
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
  brand: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[3],
  },
  wordmark: {
    ...type.display,
    fontSize: 44,
    lineHeight: 52,
    color: color.accentDark,
  },
  tagline: {
    ...type.body,
    color: color.textSecondary,
  },
  actions: {
    gap: space[3],
    paddingBottom: space[6],
  },
});
