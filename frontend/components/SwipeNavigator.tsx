/**
 * SwipeNavigator — wraps a tab screen and lets the user swipe left/right
 * to navigate to the adjacent bottom tab. Works alongside the existing
 * bottom tab bar (both methods of navigation remain available).
 *
 * Usage:
 *   <SwipeNavigator tabIndex={0}>
 *     <YourScreen />
 *   </SwipeNavigator>
 *
 * The component uses react-native-gesture-handler's PanGestureHandler with
 * activeOffsetX so vertical scroll is NOT hijacked.
 */
import React from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { GestureDetector, Gesture, Directions } from 'react-native-gesture-handler';
import { useRouter } from 'expo-router';

// Order MUST match (tabs)/_layout.tsx
export const TAB_ROUTES = [
  '/(tabs)',           // 0 - Dashboard (index)
  '/(tabs)/saude',     // 1
  '/(tabs)/treinos',   // 2 (workouts.tsx is re-exported as treinos? check below)
  '/(tabs)/corrida',   // 3
  '/(tabs)/progresso', // 4 (re-export of progress.tsx)
  '/(tabs)/nutricao',  // 5 (re-export of nutrition.tsx)
  '/(tabs)/perfil',    // 6
] as const;

// Fallback list — uses the actual file names if the pt-BR aliases don't exist
export const TAB_ROUTES_FALLBACK = [
  '/(tabs)',
  '/(tabs)/saude',
  '/(tabs)/workouts',
  '/(tabs)/running',
  '/(tabs)/progress',
  '/(tabs)/nutrition',
  '/(tabs)/perfil',
] as const;

type Props = {
  tabIndex: number;
  children: React.ReactNode;
};

export default function SwipeNavigator({ tabIndex, children }: Props) {
  const router = useRouter();

  const goTo = (idx: number) => {
    if (idx < 0 || idx >= TAB_ROUTES_FALLBACK.length) return;
    router.replace(TAB_ROUTES_FALLBACK[idx] as any);
  };

  // Use Fling gesture — fires once on a strong horizontal swipe, never
  // competes with vertical scroll inside the tab content.
  const flingLeft = Gesture.Fling()
    .direction(Directions.LEFT)
    .numberOfPointers(1)
    .onEnd(() => { goTo(tabIndex + 1); });

  const flingRight = Gesture.Fling()
    .direction(Directions.RIGHT)
    .numberOfPointers(1)
    .onEnd(() => { goTo(tabIndex - 1); });

  const composed = Gesture.Race(flingLeft, flingRight);

  // On web, react-native-gesture-handler's fling support is limited; render
  // children as-is so we don't break the web preview.
  if (Platform.OS === 'web') return <>{children}</>;

  return (
    <GestureDetector gesture={composed}>
      <View style={styles.full}>{children}</View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1 },
});
