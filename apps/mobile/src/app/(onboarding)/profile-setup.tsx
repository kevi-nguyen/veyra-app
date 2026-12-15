import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { AuthScreen } from '@/components/auth/AuthScreen';
import { AvatarEditor } from '@/components/profile/AvatarEditor';
import { Button, Card, Input } from '@/components/ui';
import { track } from '@/lib/analytics';
import { authErrorMessage, useAuth } from '@/lib/auth';
import { completeOnboarding, saveProfileSetup } from '@/lib/onboarding';
import { bioSchema, firstError } from '@/lib/validation';
import { color, space, type } from '@/theme/tokens';

const BIO_MAX = 160;

/**
 * Optional identity setup before the first authored Capsule. Finishing either
 * path refreshes the auth profile and flips the root guard into the app.
 */
export default function ProfileSetupScreen() {
  const { session, profile, refreshProfile } = useAuth();
  const [bio, setBio] = useState('');
  const [bioError, setBioError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<'save' | 'skip' | null>(null);
  // The avatar commits on pick (uploadAvatar writes avatar_path itself);
  // this state only drives the preview, replacement cleanup, and analytics.
  const [avatarPath, setAvatarPath] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);

  const finish = async (action: 'save' | 'skip') => {
    const userId = session?.user.id;
    if (!userId || submitting || avatarBusy) {
      return;
    }
    const result = bioSchema.safeParse(bio);
    if (action === 'save') {
      setBioError(firstError(result));
      if (!result.success) {
        return;
      }
    }
    const bioToSave = action === 'save' && result.success && result.data ? result.data : null;

    setSubmitting(action);
    setFormError(null);
    try {
      if (bioToSave) {
        await saveProfileSetup(userId, bioToSave);
      }
      await completeOnboarding(userId);
      track('onboarding_completed');
      track('profile_created', { bio_added: bioToSave != null, avatar_added: avatarPath != null });
      // Refreshing flips the root guard into Worlds/Studio/You.
      await refreshProfile();
    } catch (error) {
      setFormError(authErrorMessage(error));
    } finally {
      setSubmitting(null);
    }
  };

  const previewName = profile?.display_name || (profile?.username ? `@${profile.username}` : 'You');

  return (
    <AuthScreen title="Set up your profile" subtitle="Optional — you can add or change this anytime.">
      <Card>
        {session?.user.id ? (
          <AvatarEditor
            userId={session.user.id}
            name={previewName}
            currentPath={avatarPath}
            onUploaded={setAvatarPath}
            onBusyChange={setAvatarBusy}
          />
        ) : null}
        <Text style={styles.previewName}>{previewName}</Text>
        {profile?.display_name && profile.username ? (
          <Text style={styles.previewUsername}>@{profile.username}</Text>
        ) : null}
        <Text style={bio.trim() ? styles.previewBio : styles.previewPlaceholder}>
          {bio.trim() || 'Your bio appears here.'}
        </Text>
      </Card>
      <Input
        label="Bio"
        value={bio}
        onChangeText={(value) => {
          setBio(value);
          setBioError(undefined);
          setFormError(null);
        }}
        error={bioError}
        textArea
        maxLength={BIO_MAX}
        placeholder="A line or two about your world."
      />
      <Text style={styles.counter}>
        {bio.length}/{BIO_MAX}
      </Text>
      {formError ? (
        <Text style={styles.formError} accessibilityLiveRegion="polite">
          {formError}
        </Text>
      ) : null}
      <Button label="Finish" onPress={() => finish('save')} loading={submitting === 'save'} disabled={avatarBusy} />
      <Button
        label="Skip for now"
        variant="ghost"
        onPress={() => finish('skip')}
        loading={submitting === 'skip'}
        disabled={avatarBusy}
      />
    </AuthScreen>
  );
}

// The AuthScreen body uses gap: space[5]; pull the counter closer to the
// bio field so it reads as part of it.
const helperPullUp = -12;

const styles = StyleSheet.create({
  previewName: {
    ...type.h3,
    color: color.textPrimary,
  },
  previewUsername: {
    ...type.bodySmall,
    color: color.textSecondary,
    marginTop: space[1],
  },
  previewBio: {
    ...type.body,
    color: color.textPrimary,
    marginTop: space[3],
  },
  previewPlaceholder: {
    ...type.body,
    color: color.textMuted,
    marginTop: space[3],
  },
  counter: {
    ...type.caption,
    color: color.textMuted,
    marginTop: helperPullUp,
    textAlign: 'right',
  },
  formError: {
    ...type.bodySmall,
    color: color.error,
  },
});
