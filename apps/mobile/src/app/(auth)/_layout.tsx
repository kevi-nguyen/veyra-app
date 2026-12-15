import { Stack } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { color } from '@/theme/tokens';

/** Authentication, password recovery, and username claim routes. */
export default function AuthLayout() {
  const { session, passwordRecovery } = useAuth();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: color.background },
      }}>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="welcome" />
        <Stack.Screen name="sign-up" />
        <Stack.Screen name="log-in" />
        <Stack.Screen name="reset-password" />
      </Stack.Protected>
      <Stack.Protected guard={!!session && passwordRecovery}>
        <Stack.Screen name="new-password" />
      </Stack.Protected>
      <Stack.Protected guard={!!session && !passwordRecovery}>
        <Stack.Screen name="username" />
      </Stack.Protected>
    </Stack>
  );
}
