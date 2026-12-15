import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { AuthScreen } from '@/components/auth/AuthScreen';
import { Button, Input } from '@/components/ui';
import { authErrorMessage, logIn } from '@/lib/auth';
import { emailSchema, firstError } from '@/lib/validation';
import { color, type } from '@/theme/tokens';

export default function LogInScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async () => {
    const emailResult = emailSchema.safeParse(email);
    setEmailError(firstError(emailResult));
    setFormError(null);
    if (!emailResult.success || !password) {
      if (!password) {
        setFormError('Enter your password.');
      }
      return;
    }

    setSubmitting(true);
    try {
      await logIn(emailResult.data, password);
      // The root layout guard routes to the app (or username screen).
    } catch (error) {
      setFormError(authErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthScreen title="Welcome back" subtitle="Log in to your taste profile." showBack>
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
      <Input
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        placeholder="Your password"
      />
      {formError ? (
        <Text style={styles.formError} accessibilityLiveRegion="polite">
          {formError}
        </Text>
      ) : null}
      <Button label="Log in" onPress={onSubmit} loading={submitting} />
      <Button label="Forgot password?" variant="ghost" onPress={() => router.push('/reset-password')} />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  formError: {
    ...type.bodySmall,
    color: color.error,
  },
});
