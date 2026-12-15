import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { color, space, type } from '@/theme/tokens';

type Props = {
  /** Uppercase editorial eyebrow above the headline. */
  eyebrow?: string;
  title: string;
  subtitle?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * Editorial screen header: quiet eyebrow, serif headline, concise supporting
 * copy, with an intentional vertical rhythm. Reusable across the app's
 * primary screens.
 */
export function ScreenHeader({ eyebrow, title, subtitle, style }: Props) {
  return (
    <View style={style}>
      {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  eyebrow: { ...type.eyebrow, color: color.accent, marginBottom: space[2] },
  title: { ...type.display, color: color.textPrimary },
  subtitle: { ...type.bodySmall, color: color.textSecondary, marginTop: space[2], maxWidth: 320 },
});
