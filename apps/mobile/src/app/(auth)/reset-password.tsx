import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { AuthScreen } from '@/components/auth/AuthScreen';
import { Button, Input } from '@/components/ui';
import { authErrorMessage, requestPasswordReset } from '@/lib/auth';
import { emailSchema, firstError } from '@/lib/validation';
import { color, type } from '@/theme/tokens';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  const onSubmit = async () => {
    const emailResult = emailSchema.safeParse(email);
    setEmailError(firstError(emailResult));
    setFormError(null);
    if (!emailResult.success) {
      return;
    }

    setSubmitting(true);
    try {
      await requestPasswordReset(emailResult.data);
      setSent(true);
    } catch (error) {
      setFormError(authErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  if (sent) {
    return (
      <AuthScreen
        title="Check your email"
        subtitle={`If an account exists for ${email.trim().toLowerCase()}, we sent a link to reset your password. The link opens Veyra.`}>
        <Button label="Back to log in" variant="secondary" onPress={() => router.back()} />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen title="Reset your password" subtitle="Enter your email and we'll send you a reset link." showBack>
      <Input
        label="Email"
        value={email}
        onChangeText={setEmail}
        error={emailError}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        placeholder="you@example.com"
      />
      {formError ? (
        <Text style={styles.formError} accessibilityLiveRegion="polite">
          {formError}
        </Text>
      ) : null}
      <Button label="Send reset link" onPress={onSubmit} loading={submitting} />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  formError: {
    ...type.bodySmall,
    color: color.error,
  },
});
