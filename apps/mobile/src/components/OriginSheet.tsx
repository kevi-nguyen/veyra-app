import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';

import { Button, Input } from '@/components/ui';
import { track } from '@/lib/analytics';
import { ORIGIN_OPTIONS, provenanceLabel, type OriginType } from '@/lib/provenance';
import type { OriginInput } from '@/lib/upload';
import { color, radius, space, type } from '@/theme/tokens';

type OriginSheetProps = {
  /** Local uri of the picked image, shown as a small reminder of what's being labeled. */
  imageUri?: string | null;
  onCancel: () => void;
  onConfirm: (origin: OriginInput) => void;
  confirmLabel?: string;
};

const urlSchema = z.string().url();

/** Required origin form shared by every visual upload flow. */
export function OriginSheet({ imageUri, onCancel, onConfirm, confirmLabel = 'Continue' }: OriginSheetProps) {
  const [originType, setOriginType] = useState<OriginType | null>(null);
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceCreatorName, setSourceCreatorName] = useState('');
  const [sourcePlatform, setSourcePlatform] = useState('');
  const [aiTool, setAiTool] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [urlError, setUrlError] = useState<string | undefined>();

  const showSourceFields = originType === 'curated' || originType === 'remix';
  const showAiFields = originType === 'ai_generated';

  const cleaned = (value: string) => {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  /** Pasted links often lack a scheme ("pinterest.com/…") — add https:// rather than reject. */
  const normalizedUrl = (): { ok: boolean; value: string | null } => {
    const trimmed = sourceUrl.trim();
    if (!trimmed) {
      return { ok: true, value: null };
    }
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return urlSchema.safeParse(withScheme).success ? { ok: true, value: withScheme } : { ok: false, value: null };
  };

  const confirm = () => {
    if (!originType) {
      return;
    }
    const url = normalizedUrl();
    if (!url.ok) {
      setUrlError('Enter a valid link, or leave it blank.');
      return;
    }
    const origin: OriginInput = {
      originType,
      sourceUrl: showSourceFields ? url.value : null,
      sourceCreatorName: showSourceFields ? cleaned(sourceCreatorName) : null,
      sourcePlatform: showSourceFields ? cleaned(sourcePlatform) : null,
      aiTool: showAiFields ? cleaned(aiTool) : null,
      aiPrompt: showAiFields ? cleaned(aiPrompt) : null,
    };
    track('origin_label_selected', {
      origin_type: origin.originType,
      has_source_url: origin.sourceUrl != null,
      has_source_creator: origin.sourceCreatorName != null,
      has_source_platform: origin.sourcePlatform != null,
      has_ai_tool: origin.aiTool != null,
      has_ai_prompt: origin.aiPrompt != null,
    });
    onConfirm(origin);
  };

  /** Live preview of the exact label the choice produces. */
  const labelPreview = originType
    ? provenanceLabel({
        origin_type: originType,
        verification_level: 'self_labeled',
        source_url: showSourceFields ? cleaned(sourceUrl) : null,
        source_creator_name: showSourceFields ? cleaned(sourceCreatorName) : null,
        source_platform: showSourceFields ? cleaned(sourcePlatform) : null,
      })
    : null;

  return (
    <View>
      <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {imageUri ? (
          <View style={styles.previewRow}>
            <Image source={{ uri: imageUri }} style={styles.previewImage} contentFit="cover" />
            <Text style={styles.previewText}>Every visual carries an origin label. Choose what fits.</Text>
          </View>
        ) : null}
        <View style={styles.options} accessibilityRole="radiogroup">
          {ORIGIN_OPTIONS.map((option) => {
            const selected = originType === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => setOriginType(option.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={option.title}
                accessibilityHint={option.description}
                style={({ pressed }) => [
                  styles.option,
                  selected && styles.optionSelected,
                  pressed && styles.optionPressed,
                ]}>
                <Text style={[styles.optionTitle, selected && styles.optionTitleSelected]}>{option.title}</Text>
                <Text style={styles.optionDescription}>{option.description}</Text>
              </Pressable>
            );
          })}
        </View>
        {showSourceFields ? (
          <View style={styles.fields}>
            <Input
              label="Source link (optional)"
              value={sourceUrl}
              onChangeText={(value) => {
                setSourceUrl(value);
                setUrlError(undefined);
              }}
              error={urlError}
              placeholder="Where you found it"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            <Input
              label="Creator (optional)"
              value={sourceCreatorName}
              onChangeText={setSourceCreatorName}
              placeholder="Who made the original"
            />
            <Input
              label="Platform (optional)"
              value={sourcePlatform}
              onChangeText={setSourcePlatform}
              placeholder="e.g. Pinterest, a magazine"
            />
            <Text style={styles.fieldHint}>Not sure of the source? Leave these blank.</Text>
          </View>
        ) : null}
        {showAiFields ? (
          <View style={styles.fields}>
            <Input label="AI tool (optional)" value={aiTool} onChangeText={setAiTool} placeholder="e.g. Midjourney" />
            <Input
              label="Prompt (optional)"
              value={aiPrompt}
              onChangeText={setAiPrompt}
              placeholder="What you asked for"
              textArea
            />
            <Text style={styles.fieldHint}>Your prompt stays private — only the AI label is shown.</Text>
          </View>
        ) : null}
        {labelPreview ? (
          <Text style={styles.labelPreview} accessibilityLiveRegion="polite">
            Will appear as “{labelPreview}”
          </Text>
        ) : null}
      </ScrollView>
      <View style={styles.actions}>
        <Button label="Back" variant="ghost" onPress={onCancel} />
        <Button label={confirmLabel} onPress={confirm} disabled={originType == null} style={styles.confirm} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: {
    maxHeight: 440,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    marginBottom: space[4],
  },
  previewImage: {
    width: 48,
    height: 48,
    borderRadius: radius.sm,
    backgroundColor: color.surfaceMuted,
  },
  previewText: {
    ...type.bodySmall,
    color: color.textSecondary,
    flex: 1,
  },
  options: {
    gap: space[2],
  },
  option: {
    borderWidth: 1,
    borderColor: color.border,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    gap: space[1],
  },
  optionSelected: {
    borderColor: color.accent,
    backgroundColor: color.accentSoft,
  },
  optionPressed: {
    backgroundColor: color.surfaceMuted,
  },
  optionTitle: {
    ...type.body,
    fontWeight: '600',
    color: color.textPrimary,
  },
  optionTitleSelected: {
    color: color.accentDark,
  },
  optionDescription: {
    ...type.bodySmall,
    color: color.textSecondary,
  },
  fields: {
    marginTop: space[4],
    gap: space[3],
  },
  fieldHint: {
    ...type.caption,
    color: color.textMuted,
  },
  labelPreview: {
    ...type.bodySmall,
    color: color.textSecondary,
    marginTop: space[4],
    marginBottom: space[2],
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space[3],
  },
  confirm: {
    flex: 1,
    marginLeft: space[3],
  },
});
