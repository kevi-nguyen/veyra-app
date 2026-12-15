import { Feather } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Input } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useUserPieces } from '@/lib/queries/pieces';
import {
  type OwnWorldSettings,
  type PublishedCapsule,
  useOwnWorld,
  useOwnWorldSettings,
  useSaveWorldSettings,
  useUnpublishWorld,
} from '@/lib/queries/worlds';
import { STUDIO_THEME_KEYS, type StudioThemeKey } from '@/studio/document';
import { STUDIO_THEMES } from '@/studio/themes';
import { useSignedUrls } from '@/lib/signedUrls';
import { color, radius, screenPadding, space, type } from '@/theme/tokens';

export default function WorldSettingsScreen() {
  const { session, profile } = useAuth();
  const query = useOwnWorldSettings(session?.user.id);
  const world = useOwnWorld(profile?.username ?? undefined);
  if (!query.data) {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.loading}>
          <Text style={styles.lede}>{query.isError ? 'Couldn’t load World settings.' : 'Opening World settings…'}</Text>
        </View>
      </SafeAreaView>
    );
  }
  return (
    <WorldSettingsForm
      key={`${query.data.worldTitle}-${query.data.themeKey}`}
      initial={query.data}
      capsules={world.data?.capsules ?? []}
      userId={session?.user.id}
    />
  );
}

function WorldSettingsForm({
  initial,
  userId,
  capsules,
}: {
  initial: OwnWorldSettings;
  userId: string | undefined;
  capsules: PublishedCapsule[];
}) {
  const router = useRouter();
  const save = useSaveWorldSettings(userId);
  const unpublish = useUnpublishWorld();
  const pieces = useUserPieces(userId);
  const [title, setTitle] = useState(initial.worldTitle);
  const [manifesto, setManifesto] = useState(initial.manifesto);
  const [themeKey, setThemeKey] = useState<StudioThemeKey>(initial.themeKey);
  const [coverPieceId, setCoverPieceId] = useState<string | null>(initial.coverPieceId);
  const [openingCapsuleId, setOpeningCapsuleId] = useState<string | null>(initial.openingCapsuleId);
  const [backgroundColor, setBackgroundColor] = useState<string | null>(initial.backgroundColor);
  const [textColor, setTextColor] = useState<string | null>(initial.textColor);
  const [accentColor, setAccentColor] = useState<string | null>(initial.accentColor);
  const [displayTypeKey, setDisplayTypeKey] = useState(initial.displayTypeKey);
  const [bodyTypeKey, setBodyTypeKey] = useState(initial.bodyTypeKey);
  const [transitionStyle, setTransitionStyle] = useState(initial.transitionStyle);
  const coverPaths = (pieces.data ?? [])
    .map((piece) => piece.asset?.storage_path)
    .filter((path): path is string => path != null);
  const coverUrls = useSignedUrls(coverPaths);

  const submit = async () => {
    await save.mutateAsync({
      worldTitle: title,
      manifesto,
      themeKey,
      coverPieceId,
      openingCapsuleId,
      backgroundColor,
      textColor,
      accentColor,
      displayTypeKey,
      bodyTypeKey,
      transitionStyle,
    });
    router.back();
  };
  const confirmUnpublish = () =>
    Alert.alert(
      'Unpublish your World?',
      'Your World, Capsules, avatar, and composed media will stop accepting new public requests. Existing signed image links can remain valid for up to one hour.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unpublish',
          style: 'destructive',
          onPress: () => void unpublish.mutateAsync().then(() => router.back()),
        },
      ],
    );

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.bar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={styles.icon}>
          <Feather name="chevron-left" size={22} color={color.textPrimary} />
        </Pressable>
        <Text style={styles.barTitle}>World settings</Text>
        <View style={styles.icon} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lede}>
          Shape the identity around your published Capsules. These details appear on the public cover.
        </Text>
        <Input
          label="World title"
          value={title}
          onChangeText={setTitle}
          maxLength={80}
          placeholder="Your name can be the title"
        />
        <Input
          label="One-line manifesto"
          value={manifesto}
          onChangeText={setManifesto}
          maxLength={240}
          multiline
          placeholder="What holds this world together?"
        />
        <View style={styles.themes}>
          <Text style={styles.sectionTitle}>World theme</Text>
          {STUDIO_THEME_KEYS.map((key) => {
            const theme = STUDIO_THEMES[key];
            const active = themeKey === key;
            return (
              <Pressable
                key={key}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => setThemeKey(key)}
                style={[styles.theme, active && styles.themeActive]}>
                <Text style={styles.themeTitle}>{theme.label}</Text>
                <Text style={styles.themeBody}>{theme.blurb}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.coverPicker}>
          <Text style={styles.sectionTitle}>World cover</Text>
          <Text style={styles.helper}>Choose one of your Pieces, or keep a pure color field.</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.coverRow}>
            <Pressable
              accessibilityRole="radio"
              accessibilityLabel="Use theme color as World cover"
              accessibilityState={{ selected: coverPieceId == null }}
              onPress={() => setCoverPieceId(null)}
              style={[styles.coverChoice, styles.colorCover, coverPieceId == null && styles.coverChoiceActive]}>
              <Feather name="droplet" size={24} color={color.white} />
            </Pressable>
            {(pieces.data ?? []).slice(0, 30).map((piece) => {
              const path = piece.asset?.storage_path;
              const url = path ? coverUrls.data?.get(path) : null;
              const active = coverPieceId === piece.id;
              return (
                <Pressable
                  key={piece.id}
                  accessibilityRole="radio"
                  accessibilityLabel={`Use ${piece.defaultAltText || 'image'} as World cover`}
                  accessibilityState={{ selected: active }}
                  onPress={() => setCoverPieceId(piece.id)}
                  style={[styles.coverChoice, active && styles.coverChoiceActive]}>
                  {url ? <Image source={{ uri: url }} style={styles.coverImage} contentFit="cover" /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
        {capsules.length ? (
          <View style={styles.themes}>
            <Text style={styles.sectionTitle}>Opening Capsule</Text>
            <Text style={styles.helper}>Choose the first authored expression visitors encounter.</Text>
            {capsules.map((capsule) => (
              <SettingChoice
                key={capsule.id}
                label={capsule.doc.title}
                active={openingCapsuleId === capsule.id}
                onPress={() => setOpeningCapsuleId(capsule.id)}
              />
            ))}
          </View>
        ) : null}
        <View style={styles.themes}>
          <Text style={styles.sectionTitle}>World atmosphere</Text>
          <Text style={styles.helper}>
            A constrained palette changes the World shell without restyling each Capsule.
          </Text>
          <View style={styles.paletteRow}>
            {WORLD_PALETTES.map((palette) => {
              const active =
                backgroundColor === palette.background && textColor === palette.text && accentColor === palette.accent;
              return (
                <Pressable
                  key={palette.name}
                  accessibilityRole="radio"
                  accessibilityLabel={`${palette.label} World palette`}
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    setBackgroundColor(palette.background);
                    setTextColor(palette.text);
                    setAccentColor(palette.accent);
                  }}
                  style={[styles.worldPalette, active && styles.worldPaletteActive]}>
                  <View
                    style={[
                      styles.worldPaletteSwatch,
                      { backgroundColor: palette.background ?? STUDIO_THEMES[themeKey].background },
                    ]}
                  />
                  <View
                    style={[
                      styles.worldPaletteSwatch,
                      { backgroundColor: palette.text ?? STUDIO_THEMES[themeKey].text },
                    ]}
                  />
                  <View
                    style={[
                      styles.worldPaletteSwatch,
                      { backgroundColor: palette.accent ?? STUDIO_THEMES[themeKey].accent },
                    ]}
                  />
                  <Text style={styles.worldPaletteLabel}>{palette.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={styles.themes}>
          <Text style={styles.sectionTitle}>Typography</Text>
          <View style={styles.choiceRow}>
            <SettingChoice
              label="Editorial display"
              active={displayTypeKey === 'editorial'}
              onPress={() => setDisplayTypeKey('editorial')}
            />
            <SettingChoice
              label="Modern display"
              active={displayTypeKey === 'modern'}
              onPress={() => setDisplayTypeKey('modern')}
            />
          </View>
          <View style={styles.choiceRow}>
            <SettingChoice
              label="System body"
              active={bodyTypeKey === 'system'}
              onPress={() => setBodyTypeKey('system')}
            />
            <SettingChoice
              label="Serif body"
              active={bodyTypeKey === 'serif'}
              onPress={() => setBodyTypeKey('serif')}
            />
          </View>
        </View>
        <View style={styles.themes}>
          <Text style={styles.sectionTitle}>Transitions</Text>
          <View style={styles.choiceRow}>
            <SettingChoice
              label="Gentle fade"
              active={transitionStyle === 'fade'}
              onPress={() => setTransitionStyle('fade')}
            />
            <SettingChoice
              label="No motion"
              active={transitionStyle === 'none'}
              onPress={() => setTransitionStyle('none')}
            />
          </View>
        </View>
        <Button label="Save World settings" onPress={() => void submit()} loading={save.isPending} />
        {initial.isPublished ? (
          <Button
            label="Unpublish World"
            variant="destructive"
            onPress={confirmUnpublish}
            loading={unpublish.isPending}
          />
        ) : null}
        {save.isError || unpublish.isError ? (
          <Text style={styles.error}>Couldn’t save that change. Try again.</Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function SettingChoice({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.settingChoice, active && styles.settingChoiceActive]}>
      <Text style={[styles.settingChoiceText, active && styles.settingChoiceTextActive]}>{label}</Text>
    </Pressable>
  );
}

const WORLD_PALETTES = [
  { name: 'theme', label: 'Theme', background: null, text: null, accent: null },
  { name: 'ink', label: 'Ink', background: '#171513', text: '#F6F1E8', accent: '#D98A3D' },
  { name: 'clay', label: 'Clay', background: '#F0E4D6', text: '#2B211B', accent: '#9A4935' },
  { name: 'moss', label: 'Moss', background: '#E8E9DD', text: '#202820', accent: '#55705B' },
];

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background },
  bar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.border,
  },
  icon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  barTitle: { ...type.h3, color: color.textPrimary, textAlign: 'center', flex: 1 },
  content: { padding: screenPadding, paddingBottom: 80, gap: space[5] },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: screenPadding },
  lede: { ...type.body, color: color.textSecondary },
  themes: { gap: space[2] },
  coverPicker: { gap: space[2] },
  helper: { ...type.caption, color: color.textSecondary },
  coverRow: { gap: space[3], paddingVertical: space[1] },
  coverChoice: {
    width: 92,
    height: 120,
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: color.surfaceMuted,
  },
  coverChoiceActive: { borderColor: color.accent },
  colorCover: { backgroundColor: color.accentDark, alignItems: 'center', justifyContent: 'center' },
  coverImage: { width: '100%', height: '100%' },
  sectionTitle: { ...type.h2, color: color.textPrimary },
  theme: { borderWidth: 1, borderColor: color.border, borderRadius: radius.md, padding: space[3], gap: 3 },
  themeActive: { borderColor: color.accent, backgroundColor: color.surfaceMuted },
  themeTitle: { ...type.button, color: color.textPrimary },
  themeBody: { ...type.caption, color: color.textSecondary },
  error: { ...type.bodySmall, color: color.error, textAlign: 'center' },
  paletteRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  worldPalette: {
    width: '47%',
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    padding: space[2],
    borderWidth: 1,
    borderColor: color.border,
    borderRadius: radius.md,
  },
  worldPaletteActive: { borderColor: color.accent },
  worldPaletteSwatch: { width: 16, height: 28, borderRadius: 2 },
  worldPaletteLabel: { ...type.caption, color: color.textSecondary, marginLeft: 3 },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  settingChoice: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: space[3],
    borderWidth: 1,
    borderColor: color.border,
    borderRadius: radius.full,
  },
  settingChoiceActive: { backgroundColor: color.accent, borderColor: color.accent },
  settingChoiceText: { ...type.caption, color: color.textSecondary },
  settingChoiceTextActive: { color: color.white },
});
