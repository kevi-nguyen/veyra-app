import { useState } from 'react';
import { StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';

import { color, radius, space, type } from '@/theme/tokens';

type InputProps = TextInputProps & {
  label?: string;
  /** Error message shown below the field; also switches the border to the error color. */
  error?: string;
  /** Renders a taller multiline text area. */
  textArea?: boolean;
  disabled?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
};

export function Input({
  label,
  error,
  textArea = false,
  disabled = false,
  containerStyle,
  onFocus,
  onBlur,
  ...inputProps
}: InputProps) {
  const [focused, setFocused] = useState(false);

  return (
    <View style={containerStyle}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput
        {...inputProps}
        editable={!disabled}
        multiline={textArea}
        placeholderTextColor={color.textMuted}
        accessibilityLabel={inputProps.accessibilityLabel ?? label}
        accessibilityState={{ disabled }}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          textArea && styles.textArea,
          focused && styles.focused,
          error != null && styles.error,
          disabled && styles.disabled,
          inputProps.style,
        ]}
      />
      {error ? (
        <Text style={styles.errorText} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    ...type.bodySmall,
    color: color.textSecondary,
    marginBottom: space[2],
  },
  input: {
    ...type.body,
    minHeight: 48,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surface,
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    color: color.textPrimary,
  },
  textArea: {
    minHeight: 112,
    textAlignVertical: 'top',
  },
  focused: {
    borderColor: color.accent,
  },
  error: {
    borderColor: color.error,
  },
  disabled: {
    backgroundColor: color.surfaceMuted,
    color: color.textMuted,
  },
  errorText: {
    ...type.caption,
    color: color.error,
    marginTop: space[1],
  },
});
