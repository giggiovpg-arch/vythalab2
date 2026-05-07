import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import SafeScreen from '../components/SafeScreen';
import { useRouter } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { Ionicons } from '@expo/vector-icons';


const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

export default function LoginScreen() {
  const router = useRouter();
  const { setUser } = useAuth();

  const handleGoogleLogin = async () => {
    try {
      // For native builds (APK/IPA): use app's deep link scheme so OS redirects back to app
      // For web: use window.location.origin
      // Linking.createURL gives: standalone → "frontend://auth-callback", Expo Go → "exp://..."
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
              setTimeout(() => {
                router.replace('/(tabs)');
              }, 100);
            }
          }
        }
      }
    } catch (error) {
      console.log('Login error:', error);
    }
  };

  return (
    <SafeScreen includeBottom>
      <View style={styles.content}>
        <View style={styles.header}>
          <View style={styles.logoContainer}>
            <Ionicons name="fitness" size={48} color="#FFFFFF" />
          </View>
          <Text style={styles.title}>FitKeep</Text>
          <Text style={styles.subtitle}>Seu Personal Trainer no Bolso</Text>
        </View>

        <View style={styles.features}>
          <View style={styles.featureRow}>
            <Ionicons name="barbell-outline" size={20} color="#A1A1AA" />
            <Text style={styles.featureText}>Treinos inteligentes com IA</Text>
          </View>
          <View style={styles.featureRow}>
            <Ionicons name="nutrition-outline" size={20} color="#A1A1AA" />
            <Text style={styles.featureText}>Nutrição completa com macros</Text>
          </View>
          <View style={styles.featureRow}>
            <Ionicons name="trophy-outline" size={20} color="#A1A1AA" />
            <Text style={styles.featureText}>Conquistas e gamificação</Text>
          </View>
          <View style={styles.featureRow}>
            <Ionicons name="trending-up-outline" size={20} color="#A1A1AA" />
            <Text style={styles.featureText}>Progresso visível em gráficos</Text>
          </View>
        </View>

        <View style={styles.bottom}>
          <TouchableOpacity
            testID="google-login-btn"
            style={styles.loginButton}
            onPress={handleGoogleLogin}
            activeOpacity={0.8}
          >
            <Ionicons name="logo-google" size={20} color="#000000" />
            <Text style={styles.loginButtonText}>Entrar com Google</Text>
          </TouchableOpacity>
          <Text style={styles.disclaimer}>
            Fit. Track. Evolve.
          </Text>
          <View style={styles.legalRow}>
            <TouchableOpacity onPress={() => router.push('/privacy')} style={styles.privacyLink}>
              <Text style={styles.privacyText}>Privacidade</Text>
            </TouchableOpacity>
            <Text style={styles.legalDot}>•</Text>
            <TouchableOpacity onPress={() => router.push('/terms')} style={styles.privacyLink}>
              <Text style={styles.privacyText}>Termos de Uso</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'space-between',
    paddingVertical: 60,
  },
  header: {
    alignItems: 'center',
    gap: 12,
  },
  logoContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#121212',
    borderWidth: 1,
    borderColor: '#27272A',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  title: {
    fontSize: 36,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: -1,
  },
  subtitle: {
    fontSize: 16,
    color: '#A1A1AA',
    fontWeight: '500',
  },
  features: {
    gap: 16,
    paddingVertical: 32,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  featureText: {
    fontSize: 16,
    color: '#A1A1AA',
    fontWeight: '400',
  },
  bottom: {
    gap: 16,
    alignItems: 'center',
  },
  loginButton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 50,
    paddingVertical: 16,
    paddingHorizontal: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    width: '100%',
  },
  loginButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#000000',
  },
  disclaimer: {
    fontSize: 12,
    color: '#71717A',
    fontWeight: '500',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  privacyLink: {
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  privacyText: {
    fontSize: 12,
    color: '#A1A1AA',
    fontWeight: '500',
    textDecorationLine: 'underline',
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  legalDot: {
    fontSize: 12,
    color: '#52525B',
    paddingHorizontal: 2,
  },
});
