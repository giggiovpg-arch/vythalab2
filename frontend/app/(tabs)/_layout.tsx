/**
 * VythaLab — Bottom Tabs Layout + Swipe Navigation.
 * Ordem: Dashboard · Saúde · Treinos · Corrida · Progresso · Nutrição · Perfil.
 *
 * O usuário pode trocar de aba de DUAS formas:
 *   1. Tocando nos ícones do menu inferior (comportamento padrão).
 *   2. Fazendo swipe horizontal (esquerda/direita) em qualquer área da tela.
 */
import { Tabs, usePathname, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform, StyleSheet, View } from 'react-native';
import { GestureDetector, Gesture, Directions } from 'react-native-gesture-handler';
import { useTheme } from '../../context/ThemeContext';

const BOTTOM_TAB_PADDING = Platform.OS === 'android' ? 48 : 0;

// Ordem deve bater com os <Tabs.Screen> abaixo.
const TAB_PATHS = [
  '/',           // 0 Dashboard
  '/saude',      // 1
  '/workouts',   // 2 Treinos
  '/running',    // 3 Corrida
  '/progress',   // 4 Progresso
  '/nutrition',  // 5 Nutrição
  '/perfil',     // 6
];

function currentIndex(pathname: string): number {
  // Encontre o índice cuja path bate com pathname (sufixo match)
  if (pathname === '/' || pathname === '' || pathname.endsWith('/(tabs)')) return 0;
  for (let i = 1; i < TAB_PATHS.length; i++) {
    if (pathname.endsWith(TAB_PATHS[i])) return i;
  }
  return -1;
}

export default function TabLayout() {
  const { theme } = useTheme();
  const pathname = usePathname();
  const router = useRouter();

  const goRelative = (delta: number) => {
    const idx = currentIndex(pathname);
    if (idx < 0) return;
    const next = idx + delta;
    if (next < 0 || next >= TAB_PATHS.length) return;
    const path = TAB_PATHS[next];
    router.replace(`/(tabs)${path === '/' ? '' : path}` as any);
  };

  // Fling gestures so vertical scroll inside cards keeps working.
  const flingLeft = Gesture.Fling()
    .direction(Directions.LEFT)
    .numberOfPointers(1)
    .onEnd(() => goRelative(+1));

  const flingRight = Gesture.Fling()
    .direction(Directions.RIGHT)
    .numberOfPointers(1)
    .onEnd(() => goRelative(-1));

  const composed = Gesture.Race(flingLeft, flingRight);

  const TabsTree = (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: 'rgba(2,6,23,0.92)',
          borderTopColor: 'rgba(0,229,255,0.08)',
          borderTopWidth: StyleSheet.hairlineWidth,
          paddingTop: 10,
          paddingBottom: BOTTOM_TAB_PADDING + 6,
          height: 68 + BOTTOM_TAB_PADDING,
          elevation: 0,
        },
        tabBarActiveTintColor: '#00F5A0',
        tabBarInactiveTintColor: '#52525B',
        tabBarLabelStyle: {
          fontSize: 9.5,
          fontWeight: '700',
          marginTop: 3,
          letterSpacing: 0.15,
        },
        tabBarIconStyle: { marginBottom: 0 },
        tabBarItemStyle: { paddingHorizontal: 0, paddingVertical: 2 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Dashboard',
          tabBarIcon: ({ color }) => <Ionicons name="grid-outline" size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="saude"
        options={{
          title: 'Saúde',
          tabBarIcon: ({ color }) => <Ionicons name="heart-outline" size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="workouts"
        options={{
          title: 'Treinos',
          tabBarIcon: ({ color }) => <Ionicons name="barbell-outline" size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="running"
        options={{
          title: 'Corrida',
          tabBarIcon: ({ color }) => <Ionicons name="walk-outline" size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="progress"
        options={{
          title: 'Progresso',
          tabBarIcon: ({ color }) => <Ionicons name="trending-up-outline" size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="nutrition"
        options={{
          title: 'Nutrição',
          tabBarIcon: ({ color }) => <Ionicons name="nutrition-outline" size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="perfil"
        options={{
          title: 'Perfil',
          tabBarIcon: ({ color }) => <Ionicons name="person-outline" size={22} color={color} />,
        }}
      />
    </Tabs>
  );

  // Web: skip the fling gesture (não há suporte completo no DOM).
  if (Platform.OS === 'web') return TabsTree;

  return (
    <GestureDetector gesture={composed}>
      <View style={s.full}>{TabsTree}</View>
    </GestureDetector>
  );
}

const s = StyleSheet.create({ full: { flex: 1 } });
