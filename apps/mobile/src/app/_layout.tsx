import { Fraunces_500Medium, Fraunces_600SemiBold, Fraunces_700Bold, useFonts } from '@expo-google-fonts/fraunces';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, ToastProvider } from '@/components/ui';
import { track } from '@/lib/analytics';
import { AuthProvider, useAuth } from '@/lib/auth';
import { initSentry, withSentry } from '@/lib/sentry';
import { color, screenPadding, space, type } from '@/theme/tokens';

// Before the first render so errors during startup are captured too.
initSentry();

const queryClient = new QueryClient();

// Keep the splash visible until the persisted session has been restored so
// signed-in users never flash the welcome screen (§7.1 session persistence).
SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { initialized, session, profile, profileError, profileLoading, passwordRecovery, refreshProfile } = useAuth();
  // Editorial serif for headlines; a font failure falls back to system sans
  // rather than blocking the app behind the splash forever.
  const [fontsLoaded, fontError] = useFonts({ Fraunces_500Medium, Fraunces_600SemiBold, Fraunces_700Bold });
  const ready = initialized && (fontsLoaded || fontError != null);

  useEffect(() => {
    if (ready) {
      SplashScreen.hideAsync();
    }
  }, [ready]);

  if (!ready) {
    return null;
  }

  if (profileError) {
    return (
      <SafeAreaView style={styles.profileErrorScreen}>
        <View style={styles.profileErrorContent}>
          <Text style={styles.profileErrorTitle} accessibilityRole="header">
            Couldn’t load your account.
          </Text>
          <Text style={styles.profileErrorBody}>Check your connection and try again.</Text>
          <Button label="Try again" variant="secondary" loading={profileLoading} onPress={() => refreshProfile()} />
        </View>
      </SafeAreaView>
    );
  }

  // The (auth) group also hosts the post-signup username screen and the
  // set-new-password screen, both of which require a session.
  const needsAuthFlow = !session || !profile?.username || passwordRecovery;
  // Onboarding runs once after the username is claimed and never repeats.
  const needsOnboarding = !needsAuthFlow && !profile?.onboarding_completed_at;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: color.background },
      }}>
      <Stack.Protected guard={needsAuthFlow}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={needsOnboarding}>
        <Stack.Screen name="(onboarding)" />
      </Stack.Protected>
      <Stack.Screen name="world" />
      <Stack.Protected guard={!needsAuthFlow && !needsOnboarding}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="profile/edit" />
        <Stack.Screen name="studio" />
      </Stack.Protected>
    </Stack>
  );
}

const styles = StyleSheet.create({
  profileErrorScreen: {
    flex: 1,
    backgroundColor: color.background,
  },
  profileErrorContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[3],
    padding: screenPadding,
  },
  profileErrorTitle: {
    ...type.h3,
    color: color.textPrimary,
    textAlign: 'center',
  },
  profileErrorBody: {
    ...type.body,
    color: color.textSecondary,
    textAlign: 'center',
  },
});

function RootLayout() {
  useEffect(() => {
    track('session_started');
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <StatusBar style="dark" />
          <RootNavigator />
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default withSentry(RootLayout);
