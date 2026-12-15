import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { publicationIssues } from '@veyra/capsule-domain';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CapsuleRenderer } from '@/components/studio/CapsuleRenderer';
import { PieceCard } from '@/components/studio/PieceCard';
import { Button, Input } from '@/components/ui';
import { track } from '@/lib/analytics';
import {
  clearDraftRecovery,
  type DraftDocument,
  resolveDraftRecovery,
  useDraft,
  useDraftRecovery,
  usePublishCapsule,
  useSaveDraft,
} from '@/lib/queries/compositions';
import { useUserPieces } from '@/lib/queries/pieces';
import { type PublishedCapsule, usePublishedCapsule } from '@/lib/queries/worlds';
import { useAuth } from '@/lib/auth';
import { useSignedUrls } from '@/lib/signedUrls';
import { placedPieceIds, recommendedThemeKeys } from '@/studio/editor';
import { BLOCK_VARIANTS, MIN_PIECES_TO_PUBLISH, studioPublicationSchema } from '@/studio/document';
import { STUDIO_THEMES } from '@/studio/themes';
import { useDraftEditorController } from '@/studio/useDraftEditorController';
import { color, radius, screenPadding, space, type } from '@/theme/tokens';

export default function EditDraft() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session, profile } = useAuth();
  const draft = useDraft(id);
  const recovery = useDraftRecovery(id);
  const library = useUserPieces(session?.user.id);
  const live = usePublishedCapsule(session?.user.id, draft.data?.slug);

  if (draft.isLoading || recovery.isLoading || library.isLoading) return <Centered label="Opening your draft…" />;
  if (!draft.data || draft.isError || recovery.isError || library.isError)
    return <Centered label="Couldn’t open this private draft." />;
  const initial = resolveDraftRecovery(draft.data, recovery.data ?? null);
  return (
    <Editor
      initial={initial}
      live={live.data ?? null}
      pieces={library.data ?? []}
      username={profile?.username ?? null}
      onBack={() => router.back()}
      onRepairPiece={(pieceId) => router.push(`/studio/library?pieceId=${pieceId}` as Href)}
      onPublished={() =>
        profile?.username
          ? router.replace(`/world/${profile.username}/capsules/${draft.data.slug}` as Href)
          : router.back()
      }
    />
  );
}

function Editor({
  initial,
  live,
  pieces,
  username,
  onBack,
  onRepairPiece,
  onPublished,
}: {
  initial: DraftDocument;
  live: PublishedCapsule | null;
  pieces: NonNullable<ReturnType<typeof useUserPieces>['data']>;
  username: string | null;
  onBack: () => void;
  onRepairPiece: (pieceId: string) => void;
  onPublished: () => void;
}) {
  const [preview, setPreview] = useState(false);
  const [showLive, setShowLive] = useState(false);
  const save = useSaveDraft();
  const publish = usePublishCapsule();
  const { doc, dispatch, saveState, retry, flush } = useDraftEditorController({
    initial,
    save: save.mutateAsync,
  });
  const paths = useMemo(
    () => pieces.flatMap((piece) => (piece.asset?.storage_path ? [piece.asset.storage_path] : [])),
    [pieces],
  );
  const signed = useSignedUrls(paths);
  const urls = signed.data ?? new Map<string, string | null>();
  const selected = placedPieceIds(doc);
  const selectedPieces = selected.flatMap((pieceId) => pieces.find((piece) => piece.id === pieceId) ?? []);
  const themeChoices = recommendedThemeKeys(selectedPieces);
  const titleMissing = doc.title.trim().length === 0;
  const hasMissingAltText = doc.blocks.some((block) =>
    block.placements.some((placement) => {
      const altText = placement.altText.trim().toLowerCase();
      return !altText || altText === 'image in this capsule';
    }),
  );

  const openPreview = () => {
    track('visitor_preview_viewed');
    setPreview(true);
  };

  const publishNow = async () => {
    const preflight = publicationIssues(
      doc,
      selectedPieces.flatMap((piece) =>
        piece.asset
          ? [
              {
                pieceId: piece.id,
                origin: piece.asset.origin_type,
                sourceUrl: piece.asset.source_url,
                sourceCreator: piece.asset.source_creator_name,
                sourcePlatform: piece.asset.source_platform,
                parentAssetId: null,
              },
            ]
          : [],
      ),
      Boolean(username),
    );
    const provenanceIssue = preflight.find((issue) => issue.code === 'provenance_required' && issue.pieceId);
    if (provenanceIssue?.pieceId) {
      track('publication_check_failed', { reason: 'provenance_required', piece_id: provenanceIssue.pieceId });
      Alert.alert('Source needed before publication', provenanceIssue.message, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Repair source', onPress: () => onRepairPiece(provenanceIssue.pieceId!) },
      ]);
      return;
    }
    const valid = studioPublicationSchema.safeParse(doc);
    const missingAltText = doc.blocks.some((block) =>
      block.placements.some((placement) => {
        const altText = placement.altText.trim().toLowerCase();
        return !altText || altText === 'image in this capsule';
      }),
    );
    if (!valid.success || !username || missingAltText) {
      const reason = !username ? 'identity_incomplete' : missingAltText ? 'alt_text_missing' : 'document_invalid';
      track('publication_check_failed', { reason });
      Alert.alert(
        'Not ready to publish',
        missingAltText
          ? 'Add meaningful alt text for every image, then try again.'
          : `Add a title, hero, and at least ${MIN_PIECES_TO_PUBLISH} Pieces, then try again.`,
      );
      return;
    }
    try {
      await flush(valid.data);
    } catch {
      track('publication_check_failed', { reason: 'save_interrupted' });
      Alert.alert('Draft not saved', 'Reconnect and save your latest changes before making them public.');
      return;
    }
    try {
      await publish.mutateAsync(doc.capsuleId);
      await clearDraftRecovery(doc.capsuleId);
      track('capsule_published', {
        piece_count: selected.length,
        block_count: doc.blocks.length,
        theme_key: doc.themeKey,
        update: initial.isPublished,
      });
      if (!initial.isPublished) track('profile_published');
      onPublished();
    } catch (error) {
      track('publication_check_failed', { reason: 'server_validation' });
      const message = error instanceof Error ? error.message : 'Review the Capsule and try again.';
      Alert.alert('Couldn’t make this public', message);
    }
  };

  const confirmPublish = () => {
    Alert.alert(
      initial.isPublished ? 'Update the live version?' : 'Make this Capsule public?',
      initial.isPublished
        ? 'Your current live version stays unchanged until this update succeeds. A new private draft will be kept for later edits.'
        : 'This exact version will become visible on your public World and shareable on the web. A new private draft will be kept for later edits.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: initial.isPublished ? 'Update live version' : 'Make public', onPress: () => void publishNow() },
      ],
    );
  };

  if (preview) {
    const rendered = showLive && live ? live.doc : doc;
    const renderedPieces = showLive && live ? live.pieces : pieces;
    return (
      <SafeAreaView
        style={[styles.screen, { backgroundColor: STUDIO_THEMES[rendered.themeKey].background }]}
        edges={['top']}>
        <View style={styles.previewBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close visitor preview"
            onPress={() => setPreview(false)}
            style={styles.iconButton}>
            <Feather name="x" size={22} color={STUDIO_THEMES[rendered.themeKey].text} />
          </Pressable>
          <Text style={[styles.previewLabel, { color: STUDIO_THEMES[rendered.themeKey].text }]}>Visitor preview</Text>
          <View style={styles.iconButton} />
        </View>
        {live ? (
          <View style={[styles.compareBar, { borderColor: STUDIO_THEMES[rendered.themeKey].muted }]}>
            <ChoiceButton label="Draft" active={!showLive} onPress={() => setShowLive(false)} />
            <ChoiceButton label="Live" active={showLive} onPress={() => setShowLive(true)} />
          </View>
        ) : null}
        <ScrollView>
          <CapsuleRenderer doc={rendered} pieces={renderedPieces} urls={urls} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.topbar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.iconButton}>
          <Feather name="chevron-left" size={22} color={color.textPrimary} />
        </Pressable>
        <View style={styles.topTitle}>
          <Text style={styles.topTitleText}>Capsule Studio</Text>
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.saveLabel, (saveState === 'error' || titleMissing) && styles.saveError]}>
            {titleMissing
              ? 'Add a title to save'
              : saveState === 'saved'
                ? 'Saved'
                : saveState === 'saving'
                  ? 'Saving…'
                  : saveState === 'error'
                    ? 'Save interrupted'
                    : 'Changes waiting'}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Preview as visitor"
          onPress={openPreview}
          style={styles.previewButton}>
          <Feather name="eye" size={16} color={color.accent} />
          <Text style={styles.previewButtonText}>Preview</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {saveState === 'error' ? (
          <Pressable onPress={retry} accessibilityRole="button" style={styles.errorBanner}>
            <Text style={styles.errorText}>Your draft is still on this screen. Tap to retry saving.</Text>
          </Pressable>
        ) : null}
        {titleMissing ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>
              Your changes are kept on this device. Add a title to save them to your account.
            </Text>
          </View>
        ) : null}
        <Section title="Name the expression" subtitle="This leads the Capsule in visitor view.">
          <Input
            label="Title"
            value={doc.title}
            onChangeText={(value) => dispatch({ type: 'set_title', value })}
            maxLength={120}
          />
          <Input
            label="Deck (optional)"
            value={doc.deck}
            onChangeText={(value) => dispatch({ type: 'set_deck', value })}
            maxLength={280}
            multiline
          />
        </Section>
        <Section title="Starting composition" subtitle="Each choice changes hierarchy and rhythm, not only colour.">
          <View style={styles.themeRow}>
            {themeChoices.map((key, index) => {
              const theme = STUDIO_THEMES[key];
              const active = doc.themeKey === key;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    dispatch({ type: 'set_theme', value: key });
                    track('starting_composition_selected', { theme_key: key });
                    track('composition_edited', { action: 'theme_changed', block_type: 'document' });
                  }}
                  style={[styles.theme, active && styles.themeActive]}>
                  <Text style={[styles.themeTitle, active && styles.themeTitleActive]}>
                    {theme.label}
                    {index === 0 && selected.length ? ' · Recommended' : ''}
                  </Text>
                  <Text style={styles.themeBlurb}>{theme.blurb}</Text>
                </Pressable>
              );
            })}
          </View>
        </Section>
        <Section
          title={`Pieces · ${selected.length}/10`}
          subtitle="Choose from your private library. Order and hero remain yours.">
          {pieces.length === 0 ? (
            <Text style={styles.empty}>Your library is empty. Add Pieces from the Studio first.</Text>
          ) : (
            <View style={styles.grid}>
              {pieces.map((piece) => {
                const active = selected.includes(piece.id);
                return (
                  <View key={piece.id} style={styles.gridItem}>
                    <PieceCard
                      piece={piece}
                      url={urls.get(piece.asset?.storage_path ?? '') ?? null}
                      onPress={() => {
                        dispatch({ type: 'toggle_piece', piece });
                        track('pieces_selected', {
                          count: active ? selected.length - 1 : Math.min(10, selected.length + 1),
                          source_mix: piece.asset?.origin_type ?? 'unknown',
                        });
                        track('composition_edited', {
                          action: active ? 'piece_removed' : 'piece_added',
                          block_type: 'document',
                        });
                      }}
                      accessibilityLabel={`${active ? 'Remove' : 'Add'} Piece ${piece.defaultAltText ?? ''}`}
                    />
                    <View style={[styles.check, active && styles.checkActive]}>
                      {active ? <Feather name="check" size={13} color="#FFF" /> : null}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </Section>
        {selected.length ? (
          <Section
            title="Sequence & crop"
            subtitle="Set the hero, move the reading order, and keep each subject in frame.">
            {selected.map((pieceId, index) => {
              const piece = pieces.find((item) => item.id === pieceId);
              const owningBlock = doc.blocks.find((block) => block.placements.some((item) => item.pieceId === pieceId));
              const placement = owningBlock?.placements.find((item) => item.pieceId === pieceId);
              if (!piece || !placement || !owningBlock) return null;
              return (
                <View key={pieceId} style={styles.orderRow}>
                  <View style={styles.orderThumb}>
                    <PieceCard
                      piece={piece}
                      url={urls.get(piece.asset?.storage_path ?? '') ?? null}
                      accessibilityLabel={piece.defaultAltText ?? 'Piece'}
                    />
                  </View>
                  <View style={styles.orderControls}>
                    <Pressable
                      onPress={() => {
                        dispatch({ type: 'set_hero', pieceId });
                        track('composition_edited', { action: 'hero_changed', block_type: 'hero' });
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: doc.coverPieceId === pieceId }}
                      style={[styles.heroChip, doc.coverPieceId === pieceId && styles.heroChipActive]}>
                      <Feather name="star" size={14} color={doc.coverPieceId === pieceId ? '#FFF' : color.accent} />
                      <Text style={[styles.heroChipText, doc.coverPieceId === pieceId && styles.heroChipTextActive]}>
                        Hero
                      </Text>
                    </Pressable>
                    <View style={styles.miniRow}>
                      <MiniButton
                        icon="arrow-up"
                        label="Move earlier"
                        disabled={index <= 1}
                        onPress={() => {
                          dispatch({ type: 'move_piece', pieceId, direction: -1 });
                          track('composition_edited', { action: 'piece_reordered', block_type: 'document' });
                        }}
                      />
                      <MiniButton
                        icon="arrow-down"
                        label="Move later"
                        disabled={index === selected.length - 1}
                        onPress={() => {
                          dispatch({ type: 'move_piece', pieceId, direction: 1 });
                          track('composition_edited', { action: 'piece_reordered', block_type: 'document' });
                        }}
                      />
                    </View>
                    <View style={styles.miniRow}>
                      <MiniButton
                        icon="corner-up-left"
                        label="Focus top left"
                        onPress={() => {
                          dispatch({ type: 'set_focal', pieceId, x: 0.25, y: 0.25 });
                          track('composition_edited', { action: 'focal_changed', block_type: 'image' });
                        }}
                      />
                      <MiniButton
                        icon="crosshair"
                        label="Focus centre"
                        onPress={() => {
                          dispatch({ type: 'set_focal', pieceId, x: 0.5, y: 0.5 });
                          track('composition_edited', { action: 'focal_changed', block_type: 'image' });
                        }}
                      />
                      <MiniButton
                        icon="corner-down-right"
                        label="Focus bottom right"
                        onPress={() => {
                          dispatch({ type: 'set_focal', pieceId, x: 0.75, y: 0.75 });
                          track('composition_edited', { action: 'focal_changed', block_type: 'image' });
                        }}
                      />
                    </View>
                    <View style={styles.choiceRow}>
                      <ChoiceButton
                        label="Crop"
                        active={placement.cropMode === 'cover'}
                        onPress={() => dispatch({ type: 'set_crop_mode', pieceId, value: 'cover' })}
                      />
                      <ChoiceButton
                        label="Fit"
                        active={placement.cropMode === 'contain'}
                        onPress={() => dispatch({ type: 'set_crop_mode', pieceId, value: 'contain' })}
                      />
                      {owningBlock.type !== 'hero' ? (
                        <ChoiceButton
                          label={owningBlock.placements.length > 1 ? 'Isolate' : 'Group'}
                          onPress={() => dispatch({ type: 'toggle_piece_group', pieceId })}
                        />
                      ) : null}
                    </View>
                    <View style={styles.choiceRow}>
                      {(BLOCK_VARIANTS[owningBlock.type] as readonly string[]).map((variant) => (
                        <ChoiceButton
                          key={variant}
                          label={variant.replaceAll('-', ' ')}
                          active={owningBlock.variant === variant}
                          onPress={() =>
                            dispatch({ type: 'set_block_variant', blockId: owningBlock.id, value: variant })
                          }
                        />
                      ))}
                    </View>
                    <Input
                      label="Caption (optional)"
                      value={placement.caption ?? ''}
                      onChangeText={(value) => dispatch({ type: 'set_caption', pieceId, value })}
                      maxLength={500}
                    />
                    <Input
                      label="Alt text"
                      value={placement.altText}
                      onChangeText={(value) => dispatch({ type: 'set_alt_text', pieceId, value })}
                      placeholder="Describe what is visible in this image"
                      error={
                        !placement.altText.trim() || placement.altText.trim().toLowerCase() === 'image in this capsule'
                          ? 'Add a meaningful description before publishing.'
                          : undefined
                      }
                      maxLength={500}
                      textArea
                    />
                  </View>
                </View>
              );
            })}
          </Section>
        ) : null}
        <Section title="Editorial note" subtitle="Optional context inside the composition.">
          <TextInput
            accessibilityLabel="Editorial note"
            placeholder="What holds these Pieces together?"
            placeholderTextColor={color.textMuted}
            multiline
            maxLength={1000}
            value={doc.blocks.find((b) => b.type === 'text')?.config.body ?? ''}
            onChangeText={(value) => dispatch({ type: 'set_note', value })}
            style={styles.noteInput}
          />
        </Section>
        <Section title="Palette block" subtitle="Add an authored colour beat, or leave the composition image-led.">
          <View style={styles.paletteRow}>
            <ChoiceButton
              label="None"
              active={!doc.blocks.some((block) => block.type === 'palette')}
              onPress={() => dispatch({ type: 'set_palette', colors: null })}
            />
            {PALETTES.map((palette) => {
              const current = doc.blocks.find((block) => block.type === 'palette')?.config.colors;
              return (
                <Pressable
                  key={palette.name}
                  accessibilityRole="radio"
                  accessibilityLabel={`Use ${palette.name} palette`}
                  accessibilityState={{ selected: current?.join() === palette.colors.join() }}
                  onPress={() => dispatch({ type: 'set_palette', colors: palette.colors })}
                  style={styles.paletteChoice}>
                  {palette.colors.map((value) => (
                    <View key={value} style={[styles.paletteSwatch, { backgroundColor: value }]} />
                  ))}
                </Pressable>
              );
            })}
          </View>
        </Section>
        {selected.length > 0 && selected.length < MIN_PIECES_TO_PUBLISH ? (
          <Text accessibilityRole="alert" style={styles.publishHint}>
            Add {MIN_PIECES_TO_PUBLISH - selected.length} more{' '}
            {MIN_PIECES_TO_PUBLISH - selected.length === 1 ? 'Piece' : 'Pieces'} to make this a public composition.
          </Text>
        ) : null}
        <Button label="Preview as a visitor" onPress={openPreview} disabled={selected.length === 0} />
        <Button
          label={initial.isPublished ? 'Update live version' : 'Make public'}
          onPress={confirmPublish}
          loading={publish.isPending}
          disabled={
            selected.length < MIN_PIECES_TO_PUBLISH || titleMissing || hasMissingAltText || saveState === 'saving'
          }
        />
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      <Text style={styles.sectionSubtitle}>{subtitle}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}
function MiniButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.miniButton, disabled && styles.disabled]}>
      <Feather name={icon} size={15} color={color.textSecondary} />
    </Pressable>
  );
}
function ChoiceButton({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.choiceButton, active && styles.choiceButtonActive]}>
      <Text style={[styles.choiceButtonText, active && styles.choiceButtonTextActive]}>{label}</Text>
    </Pressable>
  );
}

const PALETTES = [
  { name: 'earth', colors: ['#211E1A', '#715844', '#D9C7B7', '#F6F2EB'] },
  { name: 'field', colors: ['#243128', '#5E7D61', '#D8C9A7', '#EFE9DE'] },
  { name: 'signal', colors: ['#181513', '#A33D2D', '#D98A3D', '#F7F1E6'] },
];
function Centered({ label }: { label: string }) {
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.center}>
        <ActivityIndicator color={color.accent} />
        <Text style={styles.empty}>{label}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background },
  topbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: screenPadding,
    paddingVertical: space[2],
    borderBottomWidth: 1,
    borderBottomColor: color.border,
  },
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  topTitle: { flex: 1 },
  topTitleText: { ...type.h3, color: color.textPrimary },
  saveLabel: { ...type.caption, color: color.textSecondary },
  saveError: { color: color.error },
  previewButton: { flexDirection: 'row', alignItems: 'center', gap: 5, padding: space[2] },
  previewButtonText: { ...type.button, color: color.accent },
  content: { padding: screenPadding, paddingBottom: 80, gap: space[8] },
  errorBanner: { padding: space[3], backgroundColor: '#FCE8E6', borderRadius: radius.md },
  errorText: { ...type.bodySmall, color: color.error },
  section: { gap: space[1] },
  sectionTitle: { ...type.h2, color: color.textPrimary },
  sectionSubtitle: { ...type.bodySmall, color: color.textSecondary },
  sectionBody: { gap: space[3], marginTop: space[3] },
  themeRow: { gap: space[2] },
  theme: { padding: space[3], borderWidth: 1, borderColor: color.border, borderRadius: radius.md, gap: 3 },
  themeActive: { borderColor: color.accent, backgroundColor: color.surfaceMuted },
  themeTitle: { ...type.button, color: color.textPrimary },
  themeTitleActive: { color: color.accent },
  themeBlurb: { ...type.caption, color: color.textSecondary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  gridItem: { width: '31.5%', position: 'relative' },
  check: {
    position: 'absolute',
    right: 6,
    top: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#FFF',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  checkActive: { backgroundColor: color.accent },
  empty: { ...type.body, color: color.textSecondary },
  orderRow: {
    flexDirection: 'row',
    gap: space[3],
    paddingVertical: space[2],
    borderBottomWidth: 1,
    borderBottomColor: color.border,
  },
  orderThumb: { width: 88 },
  orderControls: { flex: 1, justifyContent: 'center', gap: space[2] },
  heroChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: color.accent,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  heroChipActive: { backgroundColor: color.accent },
  heroChipText: { ...type.caption, color: color.accent },
  heroChipTextActive: { color: '#FFF' },
  miniRow: { flexDirection: 'row', gap: 6 },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  choiceButton: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: color.border,
    borderRadius: radius.full,
  },
  choiceButtonActive: { backgroundColor: color.accent, borderColor: color.accent },
  choiceButtonText: { ...type.caption, color: color.textSecondary, textTransform: 'capitalize' },
  choiceButtonTextActive: { color: color.white },
  miniButton: {
    width: 36,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: color.border,
    borderRadius: radius.sm,
  },
  disabled: { opacity: 0.3 },
  compareBar: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: space[2],
    padding: space[2],
    borderBottomWidth: 1,
  },
  paletteRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2] },
  paletteChoice: { flexDirection: 'row', width: 94, height: 36, overflow: 'hidden', borderRadius: radius.sm },
  paletteSwatch: { flex: 1 },
  publishHint: { ...type.bodySmall, color: color.accent, textAlign: 'center' },
  noteInput: {
    minHeight: 100,
    borderWidth: 1,
    borderColor: color.border,
    borderRadius: radius.md,
    padding: space[3],
    ...type.body,
    color: color.textPrimary,
    textAlignVertical: 'top',
    backgroundColor: color.surface,
  },
  previewBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  previewLabel: { ...type.button },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[3] },
});
