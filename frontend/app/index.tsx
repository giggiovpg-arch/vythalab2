import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Platform,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Brain, Apple, Activity, BarChart3 } from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

const ACCENT_CYAN = '#00E5FF';
const ACCENT_TEAL = '#00F5A0';
const TEXT_PRIMARY = '#FFFFFF';
const TEXT_MUTED = '#A1A1AA';

/**
 * Login screen — VythaLab branded.
 *
 * Replaces the legacy image-hotspot pattern with a fully responsive, real-
 * widget React Native layout. Uses lucide icons + a custom multi-color
 * Google "G" SVG to match the design mockup.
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
        const hashPart = result.url.split('#')[1];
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
    <LinearGradient colors={['#000814', '#020617', '#000000']} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* ───── Brand block ───────────────────────────── */}
          <View style={styles.brandBlock}>
            <View style={styles.logoOuter}>
              <LinearGradient
                colors={[ACCENT_CYAN, ACCENT_TEAL]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.logoBorder}
              >
                <View style={styles.logoInner}>
                  <Activity size={70} color={TEXT_PRIMARY} strokeWidth={2.2} />
                </View>
              </LinearGradient>
            </View>

            <Text style={styles.brand}>
              Vytha<Text style={styles.brandAccent}>Lab</Text>
            </Text>

            <Text style={styles.tagline}>Performance, Nutrição e Saúde</Text>
          </View>

          {/* ───── Feature list ─────────────────────────── */}
          <View style={styles.featureList}>
            <FeatureRow
              icon={<Brain size={26} color={ACCENT_CYAN} strokeWidth={1.7} />}
              label="Treinos inteligentes com IA"
            />
            <FeatureRow
              icon={<Apple size={26} color={ACCENT_CYAN} strokeWidth={1.7} />}
              label="Nutrição completa com macros"
            />
            <FeatureRow
              icon={<Activity size={26} color={ACCENT_CYAN} strokeWidth={1.7} />}
              label="Análise de métricas de saúde"
            />
            <FeatureRow
              icon={<BarChart3 size={26} color={ACCENT_TEAL} strokeWidth={1.7} />}
              label="Progresso visível em gráficos"
              last
            />
          </View>

          {/* ───── Auth buttons ─────────────────────────── */}
          <View style={styles.authBlock}>
            <TouchableOpacity
              testID="google-login-btn"
              activeOpacity={0.85}
              onPress={handleGoogleLogin}
              disabled={loading}
              style={[styles.authBtn, styles.googleBtn, loading && styles.authBtnDisabled]}
            >
              {loading ? (
                <ActivityIndicator size="small" color={ACCENT_CYAN} />
              ) : (
                <>
                  <GoogleGlyph />
                  <Text style={styles.authBtnText}>Entrar com Google</Text>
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
              <Apple size={22} color={TEXT_PRIMARY} fill={TEXT_PRIMARY} />
              <Text style={styles.authBtnText}>Entrar com Apple</Text>
            </TouchableOpacity>
          </View>

          {/* ───── Bottom tagline + footer links ────────── */}
          <View style={styles.footer}>
            <Text style={styles.motto}>FIT.  TRACK.  EVOLVE.</Text>

            <View style={styles.footerLinks}>
              <TouchableOpacity
                testID="privacy-link"
                onPress={() => router.push('/privacy')}
                hitSlop={12}
              >
                <Text style={styles.footerLink}>Privacidade</Text>
              </TouchableOpacity>
              <Text style={styles.footerSep}>•</Text>
              <TouchableOpacity
                testID="terms-link"
                onPress={() => router.push('/terms')}
                hitSlop={12}
              >
                <Text style={styles.footerLink}>Termos de Uso</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  );
}

// ───────────────────────────────────────────────────────
// Sub-components
// ───────────────────────────────────────────────────────

function FeatureRow({
  icon,
  label,
  last,
}: {
  icon: React.ReactNode;
  label: string;
  last?: boolean;
}) {
  return (
    <View style={[styles.featureRow, !last && styles.featureRowDivider]}>
      <View style={styles.featureIconWrap}>{icon}</View>
      <Text style={styles.featureLabel}>{label}</Text>
    </View>
  );
}

/**
 * Multi-color Google "G" logo rendered as inline SVG so we don't pull in an
 * extra raster asset.
 */
function GoogleGlyph() {
  return (
    <Svg width={22} height={22} viewBox="0 0 48 48">
      <Path
        fill="#FFC107"
        d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
      />
      <Path
        fill="#FF3D00"
        d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
      />
      <Path
        fill="#4CAF50"
        d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
      />
      <Path
        fill="#1976D2"
        d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.166-4.087 5.571.001-.001.002-.001.003-.002l6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
      />
    </Svg>
  );
}

// ───────────────────────────────────────────────────────
// Styles
// ───────────────────────────────────────────────────────
const styles = StyleSheet.create({
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 28,
    paddingTop: 40,
    paddingBottom: 24,
    justifyContent: 'space-between',
  },
  // ───── Brand ─────────────────────────────────────────
  brandBlock: {
    alignItems: 'center',
    marginBottom: 12,
  },
  logoOuter: {
    width: 130,
    height: 130,
    borderRadius: 65,
    alignItems: 'center',
    justifyContent: 'center',
    // Subtle cyan glow via shadow (iOS) + boxShadow (Android 14+)
    shadowColor: ACCENT_CYAN,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.55,
    shadowRadius: 18,
    elevation: 12,
  },
  logoBorder: {
    width: 130,
    height: 130,
    borderRadius: 65,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 3,
  },
  logoInner: {
    flex: 1,
    width: '100%',
    borderRadius: 62,
    backgroundColor: '#000814',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: {
    fontSize: 48,
    fontWeight: '700',
    color: TEXT_PRIMARY,
    marginTop: 22,
    letterSpacing: -1,
  },
  brandAccent: {
    color: ACCENT_CYAN,
  },
  tagline: {
    color: TEXT_MUTED,
    fontSize: 14,
    marginTop: 6,
    letterSpacing: 0.3,
  },
  // ───── Feature list ──────────────────────────────────
  featureList: {
    marginTop: 28,
    marginBottom: 24,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    gap: 16,
  },
  featureRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(0,229,255,0.15)',
  },
  featureIconWrap: {
    width: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureLabel: {
    color: TEXT_PRIMARY,
    fontSize: 15,
    fontWeight: '500',
    flex: 1,
    letterSpacing: 0.2,
  },
  // ───── Buttons ───────────────────────────────────────
  authBlock: {
    gap: 14,
    marginTop: 8,
    marginBottom: 22,
  },
  authBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    height: 56,
    borderRadius: 30,
    paddingHorizontal: 24,
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderWidth: 1.5,
  },
  authBtnDisabled: { opacity: 0.6 },
  googleBtn: {
    borderColor: ACCENT_CYAN,
    shadowColor: ACCENT_CYAN,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 10,
    elevation: 6,
  },
  appleBtn: {
    borderColor: '#3F3F46',
  },
  authBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: TEXT_PRIMARY,
    letterSpacing: 0.3,
  },
  // ───── Footer ────────────────────────────────────────
  footer: {
    alignItems: 'center',
    gap: 14,
  },
  motto: {
    color: '#52525B',
    fontSize: 11,
    letterSpacing: 4,
    fontWeight: '600',
  },
  footerLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  footerLink: {
    color: TEXT_MUTED,
    fontSize: 13,
    fontWeight: '500',
    textDecorationLine: 'underline',
  },
  footerSep: {
    color: '#52525B',
    fontSize: 12,
  },
});
