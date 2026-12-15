import { buildCapsuleRenderModel, type RenderBlock, type RenderPlacement } from '@veyra/capsule-domain';
import { Image } from 'expo-image';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Piece } from '@/lib/queries/pieces';
import { provenanceLabel } from '@/lib/provenance';
import type { StudioDocument } from '@/studio/document';
import { STUDIO_THEMES } from '@/studio/themes';

type Props = {
  doc: StudioDocument;
  pieces: Piece[];
  urls: Map<string, string | null>;
  mode?: 'preview' | 'public';
  onReportPiece?: (pieceId: string) => void;
};

export function CapsuleRenderer({ doc, pieces, urls, mode = 'preview', onReportPiece }: Props) {
  const theme = STUDIO_THEMES[doc.themeKey];
  const pieceMap = new Map(pieces.map((piece) => [piece.id, piece]));
  const model = buildCapsuleRenderModel(
    doc,
    pieces.flatMap((piece) =>
      piece.asset
        ? [
            {
              id: piece.id,
              path: piece.asset.storage_path,
              altText: piece.defaultAltText,
              origin: piece.asset.origin_type,
              verification: piece.asset.verification_level,
              sourceUrl: piece.asset.source_url,
              sourceCreator: piece.asset.source_creator_name,
              sourcePlatform: piece.asset.source_platform,
            },
          ]
        : [],
    ),
    mode === 'public' ? 'CAPSULE' : 'PRIVATE PREVIEW',
  );

  return (
    <View style={{ backgroundColor: theme.background }}>
      {model.header.mode === 'normal' ? (
        <View style={[styles.header, { paddingHorizontal: Math.max(theme.gutter, 20) }]}>
          <Text style={[styles.eyebrow, { color: theme.accent }]}>{model.header.eyebrow}</Text>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text, fontFamily: theme.display }]}>
            {model.header.title}
          </Text>
          {model.header.deck ? <Text style={[styles.deck, { color: theme.muted }]}>{model.header.deck}</Text> : null}
        </View>
      ) : null}
      {model.blocks.map((block, index) => (
        <View key={block.id} style={{ marginBottom: index === model.blocks.length - 1 ? 0 : theme.gap }}>
          <RenderedBlock block={block} header={model.header} doc={doc} pieceMap={pieceMap} urls={urls} />
        </View>
      ))}
      {mode === 'public' ? (
        <View style={[styles.colophon, { borderTopColor: theme.muted }]}>
          <Text style={[styles.colophonTitle, { color: theme.accent }]}>SOURCES</Text>
          {model.colophon.map((entry) => (
            <View key={entry.pieceId} style={styles.sourceRow}>
              <View style={styles.sourceCopy}>
                <Text style={[styles.sourceName, { color: theme.text }]}>{entry.label}</Text>
                <Text style={[styles.sourceMeta, { color: theme.muted }]}>
                  {[
                    pieceMap.get(entry.pieceId)?.asset
                      ? provenanceLabel(pieceMap.get(entry.pieceId)!.asset!)
                      : entry.origin,
                    entry.sourceCreator,
                    entry.sourcePlatform,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                {entry.sourceUrl ? (
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={`Open source for ${entry.label}`}
                    onPress={() => void Linking.openURL(entry.sourceUrl!)}>
                    <Text style={[styles.sourceLink, { color: theme.accent }]}>Open source ↗</Text>
                  </Pressable>
                ) : null}
              </View>
              {onReportPiece ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Report source ${entry.label}`}
                  onPress={() => onReportPiece(entry.pieceId)}>
                  <Text style={[styles.reportSource, { color: theme.accent }]}>Report</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function RenderedBlock({
  block,
  header,
  doc,
  pieceMap,
  urls,
}: {
  block: RenderBlock;
  header: { title: string; deck: string | null; eyebrow: string };
  doc: StudioDocument;
  pieceMap: Map<string, Piece>;
  urls: Map<string, string | null>;
}) {
  const theme = STUDIO_THEMES[doc.themeKey];
  if (block.type === 'text') {
    return (
      <View style={{ paddingHorizontal: Math.max(theme.gutter, 20) }}>
        <Text
          style={[
            block.variant === 'lede' ? styles.lede : styles.note,
            { color: theme.text, borderLeftColor: theme.accent },
          ]}>
          {block.config.body}
        </Text>
      </View>
    );
  }
  if (block.type === 'palette') {
    return (
      <View
        accessibilityRole="summary"
        accessibilityLabel={`Palette: ${block.config.colors.join(', ')}`}
        style={[styles.palette, block.variant === 'band' && styles.paletteBand, { paddingHorizontal: theme.gutter }]}>
        {block.config.colors.map((value) => (
          <View key={value} style={[styles.swatch, { backgroundColor: value }]} />
        ))}
      </View>
    );
  }
  if (block.type === 'sequence') {
    const stacked = block.sequenceColumns === 1;
    return (
      <View style={[styles.sequence, stacked && styles.sequenceStack, { paddingHorizontal: theme.gutter }]}>
        {block.placements.map((item) => (
          <View key={item.pieceId} style={stacked ? styles.sequenceStackItem : styles.sequenceItem}>
            <Frame
              placement={item}
              piece={pieceMap.get(item.pieceId)}
              url={item.path ? (urls.get(item.path) ?? null) : null}
              aspect={1}
              radius={theme.radius}
            />
            {item.caption ? <Text style={[styles.caption, { color: theme.muted }]}>{item.caption}</Text> : null}
          </View>
        ))}
      </View>
    );
  }
  const item = block.placements[0];
  if (!item) return null;
  const piece = pieceMap.get(item.pieceId);
  const bleed = block.variant === 'bleed' || block.variant === 'type-over-image';
  return (
    <View style={{ paddingHorizontal: bleed ? 0 : theme.gutter }}>
      <Frame
        placement={item}
        piece={piece}
        url={item.path ? (urls.get(item.path) ?? null) : null}
        aspect={block.type === 'hero' ? theme.heroAspect : theme.spreadAspect}
        radius={bleed ? 0 : theme.radius}>
        {block.variant === 'type-over-image' ? (
          <View style={styles.posterTitleWrap}>
            <Text style={styles.posterEyebrow}>{header.eyebrow}</Text>
            <Text accessibilityRole="header" style={[styles.posterTitle, { fontFamily: theme.display }]}>
              {header.title.toUpperCase()}
            </Text>
            {header.deck ? <Text style={styles.posterOverlayDeck}>{header.deck}</Text> : null}
          </View>
        ) : null}
      </Frame>
      {item.caption ? <Text style={[styles.caption, { color: theme.muted }]}>{item.caption}</Text> : null}
    </View>
  );
}

function Frame({
  placement,
  piece,
  url,
  aspect,
  radius,
  children,
}: {
  placement: RenderPlacement;
  piece?: Piece;
  url: string | null;
  aspect: number;
  radius: number;
  children?: React.ReactNode;
}) {
  const position = {
    left: `${Math.round(placement.focalX * 100)}%` as const,
    top: `${Math.round(placement.focalY * 100)}%` as const,
  };
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={placement.altText}
      style={[styles.frame, { aspectRatio: aspect, borderRadius: radius }]}>
      {url ? (
        <Image
          source={{ uri: url }}
          style={StyleSheet.absoluteFill}
          contentFit={placement.cropMode}
          contentPosition={position}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.missing]}>
          <Text style={styles.missingText}>{piece?.defaultAltText || placement.fallbackLabel}</Text>
        </View>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingTop: 28, paddingBottom: 12 },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 1.5, marginBottom: 8 },
  title: { fontSize: 34, lineHeight: 40 },
  deck: { fontSize: 16, lineHeight: 23, marginTop: 8 },
  frame: { width: '100%', overflow: 'hidden', backgroundColor: '#C9C0B3' },
  missing: { alignItems: 'center', justifyContent: 'center' },
  missingText: { color: '#6F675D', fontSize: 13 },
  sequence: { flexDirection: 'row', gap: 8 },
  sequenceStack: { flexDirection: 'column' },
  sequenceItem: { flex: 1 },
  sequenceStackItem: { width: '100%' },
  caption: { fontSize: 12, lineHeight: 18, paddingTop: 7 },
  palette: { minHeight: 92, flexDirection: 'row' },
  paletteBand: { minHeight: 48 },
  swatch: { flex: 1 },
  lede: { fontSize: 22, lineHeight: 31 },
  note: { fontSize: 16, lineHeight: 24, fontStyle: 'italic', borderLeftWidth: 2, paddingLeft: 14 },
  posterTitleWrap: { position: 'absolute', left: 20, right: 20, bottom: 22 },
  posterEyebrow: { color: '#FFF', fontWeight: '700', letterSpacing: 1.5, fontSize: 11 },
  posterTitle: { color: '#FFF', fontSize: 44, lineHeight: 46, marginTop: 6 },
  posterOverlayDeck: { color: '#FFF', fontSize: 15, lineHeight: 22, marginTop: 9, maxWidth: '88%' },
  colophon: { margin: 20, paddingTop: 24, borderTopWidth: StyleSheet.hairlineWidth, gap: 10 },
  colophonTitle: { fontSize: 11, fontWeight: '700', letterSpacing: 1.4 },
  sourceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 20 },
  sourceCopy: { flex: 1, gap: 2 },
  sourceName: { fontSize: 13 },
  sourceMeta: { fontSize: 12, textTransform: 'capitalize' },
  sourceLink: { fontSize: 12, fontWeight: '700', marginTop: 4 },
  reportSource: { fontSize: 12, fontWeight: '700' },
});
