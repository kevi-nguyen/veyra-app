import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { AuthScreen } from '@/components/auth/AuthScreen';
import { Button, Input } from '@/components/ui';
import { authErrorMessage, claimUsername, isUsernameAvailable, logOut, useAuth, UsernameTakenError } from '@/lib/auth';
import { displayNameSchema, firstError, USERNAME_PATTERN, USERNAME_RULES, usernameSchema } from '@/lib/validation';
import { color, type } from '@/theme/tokens';

type Availability = 'idle' | 'checking' | 'available' | 'taken';

const CHECK_DEBOUNCE_MS = 400;

/** Post-signup screen: claim a unique username (+ optional display name). */
export default function UsernameScreen() {
  const { session, refreshProfile } = useAuth();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [usernameError, setUsernameError] = useState<string | undefined>(undefined);
  const [displayNameError, setDisplayNameError] = useState<string | undefined>(undefined);
  const [checked, setChecked] = useState<{
    username: string;
    result: 'available' | 'taken' | 'error';
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const userId = session?.user.id;

  // Inline availability check (§7.1). Advisory only — the unique constraint
  // on profiles.username is what actually enforces uniqueness at save time.
  useEffect(() => {
    if (!USERNAME_PATTERN.test(username)) {
      return;
    }
    const timer = setTimeout(() => {
      isUsernameAvailable(username)
        .then((available) => setChecked({ username, result: available ? 'available' : 'taken' }))
        .catch(() => setChecked({ username, result: 'error' }));
    }, CHECK_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [username]);

  const availability: Availability = !USERNAME_PATTERN.test(username)
    ? 'idle'
    : checked?.username !== username
      ? 'checking'
      : checked.result === 'error'
        ? 'idle'
        : checked.result;

  const onChangeUsername = (value: string) => {
    setUsername(value.toLowerCase().trim());
    setUsernameError(undefined);
    setFormError(null);
  };

  const onSubmit = async () => {
    if (!userId) {
      return;
    }
    const usernameResult = usernameSchema.safeParse(username);
    const displayNameResult = displayNameSchema.safeParse(displayName);
    setUsernameError(firstError(usernameResult));
    setDisplayNameError(firstError(displayNameResult));
    setFormError(null);
    if (!usernameResult.success || !displayNameResult.success) {
      return;
    }

    setSubmitting(true);
    try {
      await claimUsername(userId, usernameResult.data, displayNameResult.data || null);
      await refreshProfile();
      // The root layout guard now routes into the app.
    } catch (error) {
      if (error instanceof UsernameTakenError) {
        setUsernameError(error.message);
        setChecked({ username, result: 'taken' });
      } else {
        setFormError(authErrorMessage(error));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const availabilityLine =
    availability === 'checking'
      ? { text: 'Checking availability…', color: color.textMuted }
      : availability === 'available'
        ? { text: `@${username} is available`, color: color.success }
        : availability === 'taken'
          ? { text: 'That username is taken.', color: color.error }
          : null;

  return (
    <AuthScreen
      title="Claim your username"
      subtitle="This is your handle on Veyra — it appears on your profile and share links.">
      <Input
        label="Username"
        value={username}
        onChangeText={onChangeUsername}
        error={usernameError}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username-new"
        textContentType="username"
        placeholder="e.g. beige.hotel"
      />
      {availabilityLine && !usernameError ? (
        <Text style={[styles.availability, { color: availabilityLine.color }]} accessibilityLiveRegion="polite">
          {availabilityLine.text}
        </Text>
      ) : (
        <Text style={styles.rules}>{USERNAME_RULES}</Text>
      )}
      <Input
        label="Display name (optional)"
        value={displayName}
        onChangeText={(value) => {
          setDisplayName(value);
          setDisplayNameError(undefined);
        }}
        error={displayNameError}
        autoComplete="name"
        textContentType="name"
        placeholder="How your name appears on your profile"
        maxLength={50}
      />
      {formError ? (
        <Text style={styles.formError} accessibilityLiveRegion="polite">
          {formError}
        </Text>
      ) : null}
      <Button label="Continue" onPress={onSubmit} loading={submitting} disabled={availability === 'taken'} />
      <Button label="Log out" variant="ghost" onPress={() => logOut()} />
    </AuthScreen>
  );
}

// The AuthScreen body uses gap: space[5]; pull the helper line closer to the
// username field so it reads as part of it.
const helperPullUp = -12;

const styles = StyleSheet.create({
  availability: {
    ...type.caption,
    marginTop: helperPullUp,
  },
  rules: {
    ...type.caption,
    color: color.textMuted,
    marginTop: helperPullUp,
  },
  formError: {
    ...type.bodySmall,
    color: color.error,
  },
});
