import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { color, radius, shadow, space } from '@/theme/tokens';

type CardProps = {
  children: React.ReactNode;
  /** Makes the card tappable with subtle press feedback. */
  onPress?: () => void;
  /** Soft lift; default is flat with a subtle border (§8.3.5). */
  elevated?: boolean;
  /** Remove inner padding, e.g. for edge-to-edge images. */
  flush?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

export function Card({ children, onPress, elevated = false, flush = false, accessibilityLabel, style }: CardProps) {
  const base = [styles.base, elevated && shadow.card, !flush && styles.padded, style];

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [...base, pressed && styles.pressed]}>
        {children}
      </Pressable>
    );
  }

  return <View style={base}>{children}</View>;
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: color.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.border,
    overflow: 'hidden',
  },
  padded: {
    padding: space[4],
  },
  pressed: {
    opacity: 0.85,
  },
});
