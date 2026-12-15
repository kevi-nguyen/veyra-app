import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { AuthScreen } from '@/components/auth/AuthScreen';
import { Button, Input, useToast } from '@/components/ui';
import { authErrorMessage, updatePassword, useAuth } from '@/lib/auth';
import { firstError, passwordSchema } from '@/lib/validation';
import { color, type } from '@/theme/tokens';

/** Reached via the reset-password email deep link (see AuthProvider). */
export default function NewPasswordScreen() {
  const { finishPasswordRecovery } = useAuth();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async () => {
    const result = passwordSchema.safeParse(password);
    setPasswordError(firstError(result));
    setFormError(null);
    if (!result.success) {
      return;
    }

    setSubmitting(true);
    try {
      await updatePassword(password);
      toast.show('Password updated', 'success');
      // Clearing the flag lets the layout guards route back into the app.
      finishPasswordRecovery();
    } catch (error) {
      setFormError(authErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthScreen title="Set a new password" subtitle="You're signed in — choose a new password to finish.">
      <Input
        label="New password"
        value={password}
        onChangeText={setPassword}
        error={passwordError}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        placeholder="At least 6 characters"
      />
      {formError ? (
        <Text style={styles.formError} accessibilityLiveRegion="polite">
          {formError}
        </Text>
      ) : null}
      <Button label="Update password" onPress={onSubmit} loading={submitting} />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  formError: {
    ...type.bodySmall,
    color: color.error,
  },
});
