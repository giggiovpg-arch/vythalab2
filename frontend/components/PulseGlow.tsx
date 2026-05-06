import { useEffect, useRef } from 'react';
import { Animated, Easing, View, StyleSheet, ViewStyle, StyleProp } from 'react-native';

interface Props {
  children: React.ReactNode;
  color?: string;
  size?: number;
  enabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Adds a pulsing colored glow halo around children to draw attention.
 */
export default function PulseGlow({ children, color = '#FFFFFF', size = 12, enabled = true, style }: Props) {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!enabled) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0, duration: 200, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [anim, enabled]);

  const scale = anim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] });
  const opacity = anim.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] });

  return (
    <View style={[styles.wrap, style]}>
      {enabled && (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: 999,
              backgroundColor: color,
              transform: [{ scale }],
              opacity,
            },
          ]}
        />
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'relative' },
});
