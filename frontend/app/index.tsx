import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useState } from 'react';
import SafeScreen from '../components/SafeScreen';
import { useRouter } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

/**
 * Login screen.
 *
 * Previously this screen rendered a single full-screen background image with
 * invisible % hotspots overlaying it. On phones whose aspect ratio didn't
 * match the image, the hotspots landed on the wrong visual elements (e.g.
 * the "Google" tap actually fired the "Apple" handler). This rewrite uses
 * a proper, responsive React Native layout inside a ScrollView so:
 *   - It fits any device size (and the user can scroll if it doesn't).
 *   - Real buttons handle taps reliably.
 *   - Terms / Privacy links are real, accessible <Text> taps.
 */
export default function LoginScreen() {
  const router = useRouter();
  const { setUser } = useAuth();
  const [loading, setLoading] = useState(false);

  const handleGoogleLogin = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const redirectUrl =
        Platform.OS === 'web'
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
            } else {
              Alert.alert('Erro de login', 'Não foi possível autenticar. Tente novamente.');
            }
          }
        }
      }
    } catch (error) {
      console.log('Login error:', error);
      Alert.alert('Erro de login', 'Algo deu errado. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  const handleAppleLogin = () => {
    // Apple Sign-In requires a native Apple Developer setup (Bundle ID,
    // Sign in with Apple service enabled, and `expo-apple-authentication`
    // installed via a development build). Until that's configured, show
    // a friendly notice rather than failing silently.
    if (Platform.OS !== 'ios') {
      Alert.alert(
        'Apple Sign-In',
        'O login com Apple está disponível apenas em dispositivos iOS.',
        [{ text: 'OK' }],
      );
      return;
    }
    Alert.alert(
      'Em breve',
      'O login com Apple será habilitado na próxima atualização para usuários iOS. Por enquanto, use o login com Google.',
      [{ text: 'OK' }],
    );
  };

  return (
    <SafeScreen includeBottom>
      <LinearGradient
        colors={['#000000', '#0A0A0A', '#000000']}
        style={styles.bg}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          {/* ───── Hero / Brand block ─────────────────────────── */}
          <View style={styles.heroBlock}>
            <View style={styles.logoCircle}>
              <Ionicons name="fitness" size={48} color="#22C55E" />
            </View>
            <Text style={styles.brand}>VythaLab</Text>
            <Text style={styles.tagline}>
              Seu laboratório completo de treino, nutrição e recuperação
            </Text>
          </View>

          {/* ───── Feature highlights ─────────────────────────── */}
          <View style={styles.features}>
            <FeatureRow icon="barbell-outline" label="Treinos com tracking inteligente" />
            <FeatureRow icon="restaurant-outline" label="Nutrição + foto → calorias com IA" />
            <FeatureRow icon="pulse-outline" label="Recuperação e wearables" />
            <FeatureRow icon="trophy-outline" label="Recordes, metas e conquistas" />
          </View>

          {/* ───── Auth buttons ───────────────────────────────── */}
          <View style={styles.authBlock}>
            <TouchableOpacity
              testID="google-login-btn"
              activeOpacity={0.85}
              onPress={handleGoogleLogin}
              disabled={loading}
              style={[styles.authBtn, styles.googleBtn, loading && styles.authBtnDisabled]}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#000" />
              ) : (
                <>
                  <GoogleIcon />
                  <Text style={styles.authBtnText}>Continuar com Google</Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              testID="apple-login-btn"
              activeOpacity={0.85}
              onPress={handleAppleLogin}
              disabled={loading}
              style={[styles.authBtn, styles.appleBtn]}
            >
              <Ionicons name="logo-apple" size={20} color="#FFF" />
              <Text style={[styles.authBtnText, styles.appleBtnText]}>
                Continuar com Apple
              </Text>
            </TouchableOpacity>
          </View>

          {/* ───── Footer ─────────────────────────────────────── */}
          <View style={styles.footer}>
            <Text style={styles.footerText}>
              Ao continuar, você concorda com nossos
            </Text>
            <View style={styles.footerLinks}>
              <TouchableOpacity
                testID="terms-link"
                onPress={() => router.push('/terms')}
                hitSlop={10}
              >
                <Text style={styles.footerLink}>Termos de Uso</Text>
              </TouchableOpacity>
              <Text style={styles.footerSep}>•</Text>
              <TouchableOpacity
                testID="privacy-link"
                onPress={() => router.push('/privacy')}
                hitSlop={10}
              >
                <Text style={styles.footerLink}>Política de Privacidade</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </LinearGradient>
    </SafeScreen>
  );
}

/** Small bullet-row showing an Ionicon + label. */
function FeatureRow({ icon, label }: { icon: any; label: string }) {
  return (
    <View style={styles.featureRow}>
      <View style={styles.featureIconWrap}>
        <Ionicons name={icon} size={16} color="#22C55E" />
      </View>
      <Text style={styles.featureLabel}>{label}</Text>
    </View>
  );
}

/** Inline Google "G" icon — avoids needing an extra asset import. */
function GoogleIcon() {
  return (
    <View style={styles.googleIconWrap}>
      <Text style={styles.googleIconText}>G</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 32,
    paddingBottom: 24,
    justifyContent: 'space-between',
  },
  // ───── Hero ───────────────────────────────────────────
  heroBlock: {
    alignItems: 'center',
    marginTop: 24,
  },
  logoCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(34,197,94,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(34,197,94,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  brand: {
    color: '#FFFFFF',
    fontSize: 36,
    fontWeight: '900',
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  tagline: {
    color: '#A1A1AA',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 300,
  },
  // ───── Feature list ──────────────────────────────────
  features: {
    marginTop: 36,
    gap: 12,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  featureIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(34,197,94,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureLabel: { color: '#E4E4E7', fontSize: 14, fontWeight: '500', flex: 1 },
  // ───── Auth buttons ──────────────────────────────────
  authBlock: { marginTop: 40, gap: 12 },
  authBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 52,
    borderRadius: 14,
    paddingHorizontal: 20,
  },
  authBtnDisabled: { opacity: 0.6 },
  googleBtn: {
    backgroundColor: '#FFFFFF',
  },
  appleBtn: {
    backgroundColor: '#0A0A0A',
    borderWidth: 1,
    borderColor: '#27272A',
  },
  authBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#000000',
  },
  appleBtnText: { color: '#FFFFFF' },
  googleIconWrap: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  googleIconText: {
    fontSize: 14,
    fontWeight: '900',
    color: '#4285F4',
  },
  // ───── Footer ─────────────────────────────────────────
  footer: {
    marginTop: 32,
    alignItems: 'center',
  },
  footerText: { color: '#71717A', fontSize: 12 },
  footerLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  footerLink: {
    color: '#A1A1AA',
    fontSize: 12,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  footerSep: { color: '#52525B', fontSize: 12 },
});
