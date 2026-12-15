import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { color, radius, space, type } from '@/theme/tokens';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive' | 'icon';

type ButtonProps = {
  label?: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  /** Icon or custom content; required for the `icon` variant. */
  children?: React.ReactNode;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

const variantStyles: Record<ButtonVariant, { container: ViewStyle; textColor: string; pressedColor: string }> = {
  primary: {
    container: { backgroundColor: color.accent },
    textColor: color.white,
    pressedColor: color.accentDark,
  },
  secondary: {
    container: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.border },
    textColor: color.textPrimary,
    pressedColor: color.surfaceMuted,
  },
  ghost: {
    container: { backgroundColor: 'transparent' },
    textColor: color.accent,
    pressedColor: color.surfaceMuted,
  },
  destructive: {
    container: { backgroundColor: color.error },
    textColor: color.white,
    pressedColor: color.errorDark,
  },
  icon: {
    container: { backgroundColor: 'transparent', width: 44, height: 44, paddingHorizontal: 0 },
    textColor: color.textPrimary,
    pressedColor: color.surfaceMuted,
  },
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  children,
  accessibilityLabel,
  style,
}: ButtonProps) {
  const v = variantStyles[variant];
  const inactive = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      hitSlop={variant === 'icon' ? space[1] : undefined}
      style={({ pressed }) => [
        styles.base,
        v.container,
        pressed && !inactive && { backgroundColor: v.pressedColor },
        disabled && styles.disabled,
        style,
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={v.textColor} />
      ) : (
        <View style={styles.content}>
          {children}
          {label ? <Text style={[styles.label, { color: v.textColor }]}>{label}</Text> : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    borderRadius: radius.md,
    paddingHorizontal: space[5],
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  label: {
    ...type.button,
  },
  disabled: {
    opacity: 0.4,
  },
});
