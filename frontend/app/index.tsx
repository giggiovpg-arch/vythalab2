import { View, StyleSheet, TouchableOpacity, Platform, ImageBackground, Alert } from 'react-native';
import SafeScreen from '../components/SafeScreen';
import { useRouter } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

// Hotspots are % of the screen (which has the same aspect ratio as the
// background image, ~0.46 — so cover-rendering doesn't crop on phones).
const HOTSPOT = {
  google:  { top: '77%',  height: '6.0%', left: '6%',  right: '6%' },
  apple:   { top: '83.7%', height: '5.7%', left: '6%',  right: '6%' },
  privacy: { top: '94%',  height: '3.6%', left: '20%', width: '23%' },
  terms:   { top: '94%',  height: '3.6%', left: '53%', width: '30%' },
};

export default function LoginScreen() {
  const router = useRouter();
  const { setUser } = useAuth();

  const handleGoogleLogin = async () => {
    try {
      const redirectUrl = Platform.OS === 'web'
        ? window.location.origin + '/auth-callback'
        : Linking.createURL('auth-callback');
      const authUrl = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
      const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);
      if (result.type === 'success' && result.url) {
        const url = result.url;
        const hashPart = url.split('#')[1];
        if (hashPart) {
          const params = new URLSearchParams(hashPart);
          const sessionId = params.get('session_id');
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
              setTimeout(() => router.replace('/(tabs)'), 100);
            }
          }
        }
      }
    } catch (error) {
      console.log('Login error:', error);
    }
  };

  const handleAppleLogin = () => {
    Alert.alert(
      'Em breve no iOS',
      'O login com Apple estará disponível na próxima versão para usuários iOS. Por enquanto, use o login com Google.',
      [{ text: 'OK' }]
    );
  };

  return (
    <SafeScreen includeBottom={false}>
      <ImageBackground
        source={require('../assets/images/vythalab-login-bg.png')}
        style={styles.bg}
        resizeMode="cover"
      >
        <TouchableOpacity
          testID="google-login-btn"
          activeOpacity={0.6}
          onPress={handleGoogleLogin}
          style={[styles.hotspot, HOTSPOT.google]}
        />
        <TouchableOpacity
          testID="apple-login-btn"
          activeOpacity={0.6}
          onPress={handleAppleLogin}
          style={[styles.hotspot, HOTSPOT.apple]}
        />
        <TouchableOpacity
          testID="privacy-link"
          activeOpacity={0.6}
          onPress={() => router.push('/privacy')}
          style={[styles.hotspot, HOTSPOT.privacy]}
        />
        <TouchableOpacity
          testID="terms-link"
          activeOpacity={0.6}
          onPress={() => router.push('/terms')}
          style={[styles.hotspot, HOTSPOT.terms]}
        />
      </ImageBackground>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  bg: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
  },
  hotspot: {
    position: 'absolute',
    // Visual aid during dev: uncomment to debug
    // backgroundColor: 'rgba(255,0,0,0.30)',
  },
});
