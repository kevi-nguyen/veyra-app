import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui';
import { color, screenPadding, space, type } from '@/theme/tokens';

type AuthScreenProps = {
  title: string;
  subtitle?: string;
  /** Shows a back chevron when the screen was pushed (sign-up, log-in, …). */
  showBack?: boolean;
  children: React.ReactNode;
};

/** Shared shell for the (auth) screens: safe area, keyboard handling, heading. */
export function AuthScreen({ title, subtitle, showBack = false, children }: AuthScreenProps) {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {showBack ? (
            <Button variant="icon" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}>
              <Ionicons name="chevron-back" size={24} color={color.textPrimary} />
            </Button>
          ) : null}
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          <View style={styles.body}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: color.background,
  },
  flex: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: screenPadding,
    paddingBottom: space[8],
  },
  back: {
    alignSelf: 'flex-start',
    marginLeft: -space[3],
    marginTop: space[2],
  },
  title: {
    ...type.h1,
    color: color.textPrimary,
    marginTop: space[6],
  },
  subtitle: {
    ...type.body,
    color: color.textSecondary,
    marginTop: space[2],
  },
  body: {
    marginTop: space[8],
    gap: space[5],
  },
});
