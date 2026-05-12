import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { AuthContext } from '../context/AuthContext';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider } from '../components/Toast';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface User {
  user_id: string;
  email: string;
  name: string;
  picture?: string;
  is_pro?: boolean;
  pro_expiry_date?: string | null;
}

export default function RootLayout() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => { checkAuth(); }, []);

  useEffect(() => {
    if (loading) return;
    const inTabs = segments[0] === '(tabs)';
    const isModal = ['paywall', 'workout-execution', 'exercise-history', 'achievements', 'profile-settings', 'notifications', 'auth-callback', 'plate-calculator', 'scan-barcode', 'templates', 'onboarding', 'recipe-generator', 'meal-planner', 'records', 'calendar', 'calendar-details', 'novo-treino', 'running-plan', 'post-run-analysis', 'weekly-insights', 'weekly-goals', 'training-time', 'my-recipes', 'theme-settings', 'macro-calculator', 'medidas', 'recovery-detail', 'macros-coach', 'tdee-recalc', 'weekly-summary', 'coach-chat'].includes(segments[0] || '');
    const isPublic = ['privacy', 'terms', 'account-deletion'].includes(segments[0] || '');
    // Redirect logged-in users that haven't onboarded
    if (user && !user.has_onboarded && segments[0] !== 'onboarding' && !isPublic) {
      router.replace('/onboarding');
      return;
    }
    if (user && !inTabs && !isModal && !isPublic) {
      router.replace('/(tabs)');
    } else if (!user && inTabs) {
      router.replace('/');
    }
  }, [user, loading]);

  const checkAuth = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const response = await fetch(`${BACKEND_URL}/api/auth/me`, { headers });
      if (response.ok) {
        setUser(await response.json());
      } else if (token) {
        await AsyncStorage.removeItem('session_token');
      }
    } catch (error) {
      console.log('Auth check failed:', error);
    } finally {
      setLoading(false);
    }
  };

  const refreshUser = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const response = await fetch(`${BACKEND_URL}/api/auth/me`, { headers });
      if (response.ok) {
        setUser(await response.json());
      }
    } catch (error) {
      console.log('refreshUser failed:', error);
    }
  };

  const logout = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/auth/logout`, { method: 'POST', headers: { 'Authorization': `Bearer ${token}` } });
    } catch (e) {}
    await AsyncStorage.removeItem('session_token');
    setUser(null);
  };

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#FFFFFF" />
        <StatusBar style="light" />
      </View>
    );
  }

  return (
    <AuthContext.Provider value={{ user, setUser, loading, logout, refreshUser }}>
      <ThemeProvider>
        <ToastProvider>
          <StatusBar style="light" translucent={false} backgroundColor="#000000" />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#000000' } }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="auth-callback" />
            <Stack.Screen name="workout-execution" options={{ presentation: 'fullScreenModal' }} />
            <Stack.Screen name="exercise-history" options={{ presentation: 'fullScreenModal' }} />
            <Stack.Screen name="achievements" options={{ presentation: 'fullScreenModal' }} />
            <Stack.Screen name="profile-settings" options={{ presentation: 'fullScreenModal' }} />
            <Stack.Screen name="notifications" options={{ presentation: 'fullScreenModal' }} />
            <Stack.Screen name="paywall" options={{ presentation: 'fullScreenModal' }} />
            <Stack.Screen name="plate-calculator" options={{ presentation: 'fullScreenModal' }} />
            <Stack.Screen name="scan-barcode" options={{ presentation: 'fullScreenModal' }} />
            <Stack.Screen name="privacy" options={{ presentation: 'fullScreenModal' }} />
            <Stack.Screen name="terms" options={{ presentation: 'fullScreenModal' }} />
            <Stack.Screen name="account-deletion" options={{ presentation: 'fullScreenModal' }} />
            <Stack.Screen name="templates" options={{ presentation: 'modal' }} />
            <Stack.Screen name="onboarding" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
            <Stack.Screen name="recipe-generator" options={{ presentation: 'modal' }} />
            <Stack.Screen name="meal-planner" options={{ presentation: 'modal' }} />
            <Stack.Screen name="weekly-summary" options={{ presentation: 'modal' }} />
            <Stack.Screen name="tdee-recalc" options={{ presentation: 'modal' }} />
            <Stack.Screen name="macros-coach" options={{ presentation: 'modal' }} />
            <Stack.Screen name="weekly-goals" options={{ presentation: 'modal' }} />
            <Stack.Screen name="training-time" options={{ presentation: 'modal' }} />
            <Stack.Screen name="my-recipes" options={{ presentation: 'modal' }} />
            <Stack.Screen name="theme-settings" options={{ presentation: 'modal' }} />
            <Stack.Screen name="coach-chat" options={{ presentation: 'modal' }} />
            <Stack.Screen name="calendar" options={{ presentation: 'modal' }} />
            <Stack.Screen name="calendar-details" options={{ presentation: 'modal' }} />
            <Stack.Screen name="novo-treino" options={{ presentation: 'modal' }} />
            <Stack.Screen name="running-plan" options={{ presentation: 'modal' }} />
            <Stack.Screen name="post-run-analysis" options={{ presentation: 'modal' }} />
            <Stack.Screen name="weekly-insights" options={{ presentation: 'modal' }} />
            <Stack.Screen name="macro-calculator" options={{ presentation: 'modal' }} />
            <Stack.Screen name="medidas" options={{ presentation: 'modal' }} />
          </Stack>
        </ToastProvider>
      </ThemeProvider>
    </AuthContext.Provider>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: '#000000', justifyContent: 'center', alignItems: 'center' },
});
