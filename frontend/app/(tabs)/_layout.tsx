/**
 * VythaLab — Bottom Tabs Layout.
 * Ordem: Dashboard · Saúde · Treinos · Corrida · Progresso · Nutrição · Perfil.
 */
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';

const BOTTOM_TAB_PADDING = Platform.OS === 'android' ? 48 : 0;

export default function TabLayout() {
  const { theme } = useTheme();
  return (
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
        tabBarIconStyle: {
          marginBottom: 0,
        },
        tabBarItemStyle: {
          paddingHorizontal: 0,
          paddingVertical: 2,
        },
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
      {/* No hidden tabs — all sections visible. Other routes are outside (tabs)/ */}
    </Tabs>
  );
}
