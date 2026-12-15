import { useState } from 'react';
import { Animated, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

type Props = PressableProps & {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Scale at full press. Smaller = more pronounced. */
  scaleTo?: number;
};

/**
 * Pressable with a subtle spring scale on press — the tactile, restrained
 * feedback used across interactive creative surfaces. Replaces flat opacity
 * dims while preserving nested pressable behavior.
 */
export function PressableScale({ children, style, scaleTo = 0.97, onPressIn, onPressOut, ...props }: Props) {
  // useState initializer (not useRef) so the Animated.Value is created once
  // without tripping the react-hooks/refs lint rule.
  const [scale] = useState(() => new Animated.Value(1));

  const springTo = (value: number) =>
    Animated.spring(scale, { toValue: value, useNativeDriver: true, speed: 40, bounciness: 0 }).start();

  return (
    <Pressable
      onPressIn={(event) => {
        springTo(scaleTo);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        springTo(1);
        onPressOut?.(event);
      }}
      {...props}>
      <Animated.View style={[{ transform: [{ scale }] }, style]}>{children}</Animated.View>
    </Pressable>
  );
}
