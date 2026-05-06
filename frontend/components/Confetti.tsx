import { useEffect, useRef } from 'react';
import { Animated, Dimensions, View, StyleSheet, Easing } from 'react-native';

const SCREEN = Dimensions.get('window');
const COLORS = ['#FFD400', '#22C55E', '#3B82F6', '#F472B6', '#FB923C', '#FFFFFF'];

function Particle({ index, total }: { index: number; total: number }) {
  const x = useRef(new Animated.Value(SCREEN.width / 2)).current;
  const y = useRef(new Animated.Value(SCREEN.height / 3)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const rotate = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const angle = (index / total) * Math.PI * 2;
    const speed = 180 + Math.random() * 220;
    const dx = Math.cos(angle) * speed;
    const dy = Math.sin(angle) * speed - 80;
    const duration = 1100 + Math.random() * 700;
    Animated.parallel([
      Animated.timing(x, { toValue: SCREEN.width / 2 + dx, duration, useNativeDriver: true, easing: Easing.out(Easing.cubic) }),
      Animated.timing(y, { toValue: SCREEN.height / 3 + dy + 220, duration, useNativeDriver: true, easing: Easing.in(Easing.cubic) }),
      Animated.timing(opacity, { toValue: 0, duration, useNativeDriver: true, easing: Easing.in(Easing.quad) }),
      Animated.loop(Animated.timing(rotate, { toValue: 1, duration: 600, useNativeDriver: true })),
    ]).start();
  }, []);

  const color = COLORS[index % COLORS.length];
  const spin = rotate.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.particle,
        {
          backgroundColor: color,
          transform: [{ translateX: x }, { translateY: y }, { rotate: spin }],
          opacity,
        },
      ]}
    />
  );
}

export default function Confetti({ count = 36, fireKey }: { count?: number; fireKey?: any }) {
  // remount when fireKey changes
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Array.from({ length: count }).map((_, i) => (
        <Particle key={`${fireKey}-${i}`} index={i} total={count} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  particle: {
    position: 'absolute',
    top: -6,
    left: -6,
    width: 10,
    height: 6,
    borderRadius: 2,
  },
});
