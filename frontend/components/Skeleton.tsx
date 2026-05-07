import { useEffect, useRef } from 'react';
import { Animated, Easing, View, StyleSheet, ViewStyle, StyleProp } from 'react-native';

interface Props {
  width?: number | string;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Pulsing skeleton placeholder.
 * Use to replace ActivityIndicator while content is loading.
 */
export function Skeleton({ width = '100%', height = 16, borderRadius = 6, style }: Props) {
  const opacity = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.7, duration: 800, useNativeDriver: true, easing: Easing.inOut(Easing.ease) }),
        Animated.timing(opacity, { toValue: 0.35, duration: 800, useNativeDriver: true, easing: Easing.inOut(Easing.ease) }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return <Animated.View style={[{ width, height, borderRadius, backgroundColor: '#27272A', opacity }, style]} />;
}

/**
 * Pre-built skeleton mimicking Dashboard top section (header + actions + nutrition card).
 */
export function DashboardSkeleton() {
  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View>
          <Skeleton width={120} height={20} />
          <View style={{ height: 8 }} />
          <Skeleton width={180} height={14} />
        </View>
        <Skeleton width={48} height={48} borderRadius={24} />
      </View>
      <View style={{ height: 16 }} />
      <Skeleton width="60%" height={12} />
      <View style={{ height: 10 }} />
      <View style={styles.row4}>
        <Skeleton width="23.5%" height={68} borderRadius={14} />
        <Skeleton width="23.5%" height={68} borderRadius={14} />
        <Skeleton width="23.5%" height={68} borderRadius={14} />
        <Skeleton width="23.5%" height={68} borderRadius={14} />
      </View>
      <View style={{ height: 16 }} />
      <Skeleton width="100%" height={110} borderRadius={14} />
      <View style={{ height: 12 }} />
      <Skeleton width="100%" height={88} borderRadius={14} />
      <View style={{ height: 12 }} />
      <Skeleton width="100%" height={140} borderRadius={14} />
    </View>
  );
}

/**
 * Skeleton list rows for Workouts, Nutrition meals, History, etc.
 */
export function ListSkeleton({ rows = 4, height = 70 }: { rows?: number; height?: number }) {
  return (
    <View testID="skeleton-loader" style={{ gap: 8 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} width="100%" height={height} borderRadius={14} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  row4: { flexDirection: 'row', justifyContent: 'space-between' },
});
