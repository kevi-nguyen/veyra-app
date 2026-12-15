import { Stack } from 'expo-router';

import { color } from '@/theme/tokens';

/**
 * Onboarding introduces the authored artifact, then collects optional profile
 * identity before handing the creator to Studio.
 */
export default function OnboardingLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: color.background },
      }}>
      <Stack.Screen name="intro" />
      <Stack.Screen name="profile-setup" />
    </Stack>
  );
}
