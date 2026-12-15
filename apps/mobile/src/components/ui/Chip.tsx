import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { color, radius, space } from '@/theme/tokens';

type ChipProps = {
  label: string;
  /** Selected chips fill with the soft accent (aesthetic selection, active filters). */
  selected?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Chip({ label, selected = false, onPress, disabled = false, style }: ChipProps) {
  const interactive = onPress != null && !disabled;

  return (
    <Pressable
      onPress={onPress}
      disabled={!interactive}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => [
        styles.base,
        selected ? styles.selected : styles.unselected,
        pressed && interactive && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}>
      <Text style={[styles.label, selected && styles.labelSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.full,
    paddingHorizontal: space[3],
    paddingVertical: 7,
    alignSelf: 'flex-start',
    minHeight: 34,
    justifyContent: 'center',
  },
  unselected: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: color.border,
  },
  // Selected filters fill with deep espresso — a confident, editorial active state.
  selected: {
    backgroundColor: color.accentDark,
    borderWidth: 1,
    borderColor: color.accentDark,
  },
  pressed: {
    opacity: 0.7,
  },
  disabled: {
    opacity: 0.4,
  },
  label: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: color.textSecondary,
  },
  labelSelected: {
    color: color.surface,
    fontWeight: '600',
  },
});
