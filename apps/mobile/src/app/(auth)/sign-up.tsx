import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AuthScreen } from '@/components/auth/AuthScreen';
import { Button, Input } from '@/components/ui';
import { track } from '@/lib/analytics';
import { authErrorMessage, signUp } from '@/lib/auth';
import { PUBLIC_WEB_URL } from '@/lib/site';
import { emailSchema, firstError, passwordSchema } from '@/lib/validation';
import { color, radius, space, type } from '@/theme/tokens';

const TERMS_URL = PUBLIC_WEB_URL + '/terms';
const PRIVACY_URL = PUBLIC_WEB_URL + '/privacy';

export default function SignUpScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; agreed?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);

  const onSubmit = async () => {
    const emailResult = emailSchema.safeParse(email);
    const passwordResult = passwordSchema.safeParse(password);
    const nextErrors = {
      email: firstError(emailResult),
      password: firstError(passwordResult),
      agreed: agreed ? undefined : 'Please accept the Terms and Privacy Policy to continue.',
    };
    setErrors(nextErrors);
    setFormError(null);
    if (nextErrors.email || nextErrors.password || nextErrors.agreed || !emailResult.success) {
      return;
    }

    setSubmitting(true);
    try {
      const { needsConfirmation } = await signUp(emailResult.data, password);
      track('user_signed_up');
      if (needsConfirmation) {
        // No session yet (email confirmation on): the layout guard can't
        // advance, so show the check-your-email state instead of freezing.
        setAwaitingConfirmation(true);
      }
      // Otherwise routing to the username screen happens via the (auth) guard.
    } catch (error) {
      setFormError(authErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  if (awaitingConfirmation) {
    return (
      <AuthScreen
        title="Check your email"
        subtitle={`We sent a confirmation link to ${email}. Tap it to finish creating your account, then log in.`}
        showBack>
        <Button label="Go to log in" onPress={() => router.replace('/log-in')} />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen title="Create your account" subtitle="Start building a profile for your taste." showBack>
      <Input
        label="Email"
        value={email}
        onChangeText={setEmail}
        error={errors.email}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        placeholder="you@example.com"
      />
      <Input
        label="Password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        placeholder="At least 6 characters"
      />
      <View>
        {/* The checkbox is its own control so tapping a link doesn't also
            toggle it (nested Text onPress inside the Pressable fired both). */}
        <View style={styles.agreeRow}>
          <Pressable
            onPress={() => setAgreed((v) => !v)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreed }}
            accessibilityLabel="I agree to the Terms of Service and Privacy Policy"
            hitSlop={space[2]}
            style={[styles.checkbox, agreed && styles.checkboxChecked]}>
            {agreed ? <Ionicons name="checkmark" size={14} color={color.white} /> : null}
          </Pressable>
          <Text style={styles.agreeText}>
            I agree to the{' '}
            <Text style={styles.link} accessibilityRole="link" onPress={() => Linking.openURL(TERMS_URL)}>
              Terms of Service
            </Text>{' '}
            and{' '}
            <Text style={styles.link} accessibilityRole="link" onPress={() => Linking.openURL(PRIVACY_URL)}>
              Privacy Policy
            </Text>
            .
          </Text>
        </View>
        {errors.agreed ? (
          <Text style={styles.errorText} accessibilityLiveRegion="polite">
            {errors.agreed}
          </Text>
        ) : null}
      </View>
      {formError ? (
        <Text style={styles.formError} accessibilityLiveRegion="polite">
          {formError}
        </Text>
      ) : null}
      <Button label="Create account" onPress={onSubmit} loading={submitting} />
      <Button label="I already have an account" variant="ghost" onPress={() => router.replace('/log-in')} />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  agreeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space[3],
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: radius.sm - 2,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxChecked: {
    backgroundColor: color.accent,
    borderColor: color.accent,
  },
  agreeText: {
    ...type.bodySmall,
    color: color.textSecondary,
    flex: 1,
  },
  link: {
    color: color.accent,
    textDecorationLine: 'underline',
  },
  errorText: {
    ...type.caption,
    color: color.error,
    marginTop: space[2],
  },
  formError: {
    ...type.bodySmall,
    color: color.error,
  },
});
