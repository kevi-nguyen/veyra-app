import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { ORIGIN_SHORT_LABEL, provenanceLabel, type ProvenanceFields } from '@/lib/provenance';
import { color, radius, space, type } from '@/theme/tokens';

type ProvenanceBadgeProps = {
  asset: ProvenanceFields;
  /** Short origin word only ("Original") — for small grid tiles. */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Provenance badge: the careful origin label on Pieces and compositions,
 * and capsule detail. Slightly translucent surface so it can sit directly on
 * images. The full label is always exposed to screen readers, even in compact
 * mode.
 */
export function ProvenanceBadge({ asset, compact = false, style }: ProvenanceBadgeProps) {
  const fullLabel = provenanceLabel(asset);
  return (
    <View style={[styles.badge, style]} accessible accessibilityLabel={fullLabel}>
      <Text style={styles.text} numberOfLines={1}>
        {compact ? ORIGIN_SHORT_LABEL[asset.origin_type] : fullLabel}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.border,
    // Surface (#FFFDF9) at 92% so the badge stays readable over images.
    backgroundColor: 'rgba(255, 253, 249, 0.92)',
    paddingHorizontal: space[2],
    paddingVertical: 2,
  },
  text: {
    ...type.caption,
    color: color.textSecondary,
  },
});
