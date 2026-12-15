import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';

import { Button, Input } from '@/components/ui';
import type { Piece } from '@/lib/queries/pieces';
import { useUpdatePieceProvenance } from '@/lib/queries/pieces';
import { color, space, type } from '@/theme/tokens';

const sourceUrlSchema = z.string().url().max(2048);

export function ProvenanceEditor({
  piece,
  onDone,
  onCancel,
}: {
  piece: Piece;
  onDone: () => void;
  onCancel: () => void;
}) {
  const asset = piece.asset;
  const [sourceUrl, setSourceUrl] = useState(asset?.source_url ?? '');
  const [sourceCreator, setSourceCreator] = useState(asset?.source_creator_name ?? '');
  const [sourcePlatform, setSourcePlatform] = useState(asset?.source_platform ?? '');
  const [error, setError] = useState<string | null>(null);
  const update = useUpdatePieceProvenance();

  const clean = (value: string) => value.trim() || null;
  const save = async () => {
    let url = clean(sourceUrl);
    if (url && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = `https://${url}`;
    if (url && !sourceUrlSchema.safeParse(url).success) {
      setError('Enter a valid http(s) source link, or leave it blank.');
      return;
    }
    setError(null);
    try {
      await update.mutateAsync({
        pieceId: piece.id,
        patch: { sourceUrl: url, sourceCreatorName: clean(sourceCreator), sourcePlatform: clean(sourcePlatform) },
      });
      onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update this source.');
    }
  };

  if (!asset || !['curated', 'remix'].includes(asset.origin_type)) {
    return <Text style={styles.copy}>Original and AI-generated Pieces do not require public source credits.</Text>;
  }
  return (
    <View style={styles.form}>
      <Text style={styles.copy}>Repair the source in place. The Piece and every Capsule placement stay intact.</Text>
      <Input
        label="Source link"
        value={sourceUrl}
        onChangeText={setSourceUrl}
        autoCapitalize="none"
        keyboardType="url"
      />
      <Input label="Creator" value={sourceCreator} onChangeText={setSourceCreator} />
      <Input label="Platform" value={sourcePlatform} onChangeText={setSourcePlatform} />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button label="Cancel" variant="ghost" onPress={onCancel} />
        <Button label="Save source" onPress={() => void save()} loading={update.isPending} style={styles.save} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[3] },
  copy: { ...type.bodySmall, color: color.textSecondary },
  error: { ...type.bodySmall, color: color.error },
  actions: { flexDirection: 'row', alignItems: 'center' },
  save: { flex: 1, marginLeft: space[3] },
});
