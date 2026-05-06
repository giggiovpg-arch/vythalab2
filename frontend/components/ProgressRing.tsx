import { useEffect, useRef } from 'react';
import { Animated, Easing, View, Text, StyleSheet } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface Props {
  size?: number;
  strokeWidth?: number;
  progress: number; // 0..1
  trackColor?: string;
  color?: string;
  centerLabel?: string;
  centerSubLabel?: string;
  duration?: number;
}

export default function ProgressRing({
  size = 120,
  strokeWidth = 10,
  progress,
  trackColor = '#27272A',
  color = '#FFFFFF',
  centerLabel,
  centerSubLabel,
  duration = 700,
}: Props) {
  const clamped = Math.max(0, Math.min(1, progress));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: clamped,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [clamped, anim, duration]);

  const dashOffset = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [circumference, 0],
  });

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={trackColor}
          strokeWidth={strokeWidth}
          fill="transparent"
        />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          fill="transparent"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={dashOffset as any}
        />
      </Svg>
      {(centerLabel || centerSubLabel) && (
        <View style={styles.center}>
          {centerLabel ? <Text style={styles.label}>{centerLabel}</Text> : null}
          {centerSubLabel ? <Text style={styles.sub}>{centerSubLabel}</Text> : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  label: { color: '#FFF', fontSize: 22, fontWeight: '900', letterSpacing: -0.5 },
  sub: { color: '#71717A', fontSize: 9, fontWeight: '700', marginTop: 2, letterSpacing: 0.5, textTransform: 'uppercase' },
});
