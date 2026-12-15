import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';

import { AuthScreen } from '@/components/auth/AuthScreen';
import { AvatarEditor } from '@/components/profile/AvatarEditor';
import { Button, Input, useToast } from '@/components/ui';
import { track } from '@/lib/analytics';
import { authErrorMessage, useAuth } from '@/lib/auth';
import { updateProfile, useProfileView, type ProfileViewData } from '@/lib/queries/profiles';
import { bioSchema, displayNameSchema, firstError } from '@/lib/validation';
import { color, space, type } from '@/theme/tokens';

const BIO_MAX = 160;

/** Edit display name, bio, and avatar from fresh profile data. */
export default function EditProfileScreen() {
  const { profile: ownProfile } = useAuth();
  const username = ownProfile?.username ?? null;
  const profileQuery = useProfileView(username);

  return (
    <AuthScreen title="Edit profile" subtitle={username ? `@${username}` : undefined} showBack>
      {profileQuery.isPending ? (
        <ActivityIndicator color={color.accent} style={styles.loading} />
      ) : profileQuery.isError || !profileQuery.data ? (
        <>
          <Text style={styles.stateBody}>Couldn’t load your profile. Check your connection and try again.</Text>
          <Button label="Try again" variant="secondary" onPress={() => profileQuery.refetch()} />
        </>
      ) : (
        <EditProfileForm profile={profileQuery.data} />
      )}
    </AuthScreen>
  );
}

function EditProfileForm({ profile }: { profile: ProfileViewData }) {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const toast = useToast();

  const [displayName, setDisplayName] = useState(profile.display_name ?? '');
  const [bio, setBio] = useState(profile.bio ?? '');
  // Avatar commits on pick (independent of Save); track the fresh path so a
  // second change in the same visit replaces the right object.
  const [avatarPath, setAvatarPath] = useState(profile.avatar_path);
  const [displayNameError, setDisplayNameError] = useState<string | undefined>(undefined);
  const [bioError, setBioError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const userId = session?.user.id;
    if (!userId || saving) {
      return;
    }
    const nameResult = displayNameSchema.safeParse(displayName);
    const bioResult = bioSchema.safeParse(bio);
    setDisplayNameError(firstError(nameResult));
    setBioError(firstError(bioResult));
    if (!nameResult.success || !bioResult.success) {
      return;
    }
    const nextDisplayName = nameResult.data || null;
    const nextBio = bioResult.data || null;

    setSaving(true);
    setFormError(null);
    try {
      await updateProfile(userId, { display_name: nextDisplayName, bio: nextBio });
      track('profile_edited', {
        display_name_changed: nextDisplayName !== profile.display_name,
        bio_changed: nextBio !== profile.bio,
      });
      // Prefix match: refreshes the profile view, capsules, and the auth
      // provider's own-profile row (display_name lives there too).
      await queryClient.invalidateQueries({ queryKey: ['profile'] });
      toast.show('Profile updated.', 'success');
      router.back();
    } catch (error) {
      setFormError(authErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const onAvatarUploaded = (path: string) => {
    setAvatarPath(path);
    track('profile_edited', { avatar_changed: true });
    // Refreshes the profile view (and this form's source row) everywhere.
    void queryClient.invalidateQueries({ queryKey: ['profile'] });
    toast.show('Photo updated.', 'success');
  };

  return (
    <>
      {session?.user.id ? (
        <AvatarEditor
          userId={session.user.id}
          name={profile.display_name || profile.username}
          currentPath={avatarPath}
          onUploaded={onAvatarUploaded}
        />
      ) : null}
      <Input
        label="Display name"
        value={displayName}
        onChangeText={(value) => {
          setDisplayName(value);
          setDisplayNameError(undefined);
          setFormError(null);
        }}
        error={displayNameError}
        maxLength={50}
        autoCapitalize="words"
        placeholder="How your name appears"
      />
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
        placeholder="A line or two about your taste."
      />
      <Text style={styles.counter}>
        {bio.length}/{BIO_MAX}
      </Text>
      {formError ? (
        <Text style={styles.formError} accessibilityLiveRegion="polite">
          {formError}
        </Text>
      ) : null}
      <Button label="Save" onPress={save} loading={saving} />
    </>
  );
}

// The AuthScreen body uses gap: space[5]; pull the counter closer to the
// bio field so it reads as part of it.
const helperPullUp = -12;

const styles = StyleSheet.create({
  loading: {
    marginTop: space[8],
  },
  stateBody: {
    ...type.body,
    color: color.textSecondary,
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
