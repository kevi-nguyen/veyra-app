import { useEffect, useState } from 'react';
import { Animated, StyleSheet, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';

import { color, radius } from '@/theme/tokens';

type Props = {
  width?: DimensionValue;
  height?: DimensionValue;
  /** Corner radius; defaults to the small card radius. */
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
};

/**
 * A quietly pulsing placeholder block for loading states — precise, not a
 * spinner. Compose several to sketch a screen's layout while data arrives.
 */
export function Skeleton({ width = '100%', height, borderRadius = radius.sm, style }: Props) {
  const [opacity] = useState(() => new Animated.Value(0.5));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return <Animated.View style={[styles.block, { width, height, borderRadius, opacity }, style]} />;
}

const styles = StyleSheet.create({
  block: { backgroundColor: color.surfaceMuted },
});
