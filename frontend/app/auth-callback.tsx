import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import SafeScreen from '../components/SafeScreen';
import { useEffect, useRef } from 'react';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

export default function AuthCallbackScreen() {
  const router = useRouter();
  const { setUser } = useAuth();
  const hasProcessed = useRef(false);

  useEffect(() => {
    if (hasProcessed.current) return;
    hasProcessed.current = true;
    handleCallback();
  }, []);

  const handleCallback = async () => {
    try {
      // Extract session_id from URL hash/fragment
      let sessionId: string | null = null;

      // On web, check window.location.hash
      if (typeof window !== 'undefined' && window.location.hash) {
        const hashParams = new URLSearchParams(window.location.hash.substring(1));
        sessionId = hashParams.get('session_id');
      }

      // Also check URL search params as fallback
      if (!sessionId && typeof window !== 'undefined') {
        const urlParams = new URLSearchParams(window.location.search);
        sessionId = urlParams.get('session_id');
      }

      if (sessionId) {
        const response = await fetch(`${BACKEND_URL}/api/auth/session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session_id: sessionId }),
        });

        if (response.ok) {
          const data = await response.json();
          await AsyncStorage.setItem('session_token', data.session_token);
          setUser(data);
          // Navigate to dashboard
          setTimeout(() => {
            router.replace('/(tabs)');
          }, 100);
          return;
        }
      }

      // If no session_id or exchange failed, go back to login
      router.replace('/');
    } catch (error) {
      console.log('Auth callback error:', error);
      router.replace('/');
    }
  };

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color="#FFFFFF" />
      <Text style={styles.text}>Autenticando...</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  text: {
    color: '#A1A1AA',
    fontSize: 14,
    fontWeight: '500',
  },
});
