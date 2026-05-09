import { View, Text, StyleSheet, TouchableOpacity, Platform, ScrollView, Image, Alert } from 'react-native';
import SafeScreen from '../components/SafeScreen';
import { useRouter } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Defs, LinearGradient as SvgGrad, Stop, Text as SvgText } from 'react-native-svg';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

// Brand gradient (left → right) used in logo / accents.
const GRAD_BLUE = '#2C7BFF';
const GRAD_TEAL = '#22C7FF';
const GRAD_GREEN = '#22E59A';

// ---------- small helpers ----------

/** A gradient-bordered button. Uses 1px outer LinearGradient + inner solid fill. */
function GradientBorderButton({
  children,
  onPress,
  colors,
  testID,
  disabled,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  colors: string[];
  testID?: string;
  disabled?: boolean;
}) {
  return (
    <LinearGradient
      colors={colors as [string, string, ...string[]]}
      start={{ x: 0, y: 0.5 }}
      end={{ x: 1, y: 0.5 }}
      style={styles.btnOuter}
    >
      <TouchableOpacity
        testID={testID}
        activeOpacity={0.8}
        onPress={onPress}
        disabled={disabled}
        style={styles.btnInner}
      >
        {children}
      </TouchableOpacity>
    </LinearGradient>
  );
}

// SVG icons drawn inline so they match the gradient brand exactly.
const FeatureIcon = ({ name }: { name: string }) => {
  const SIZE = 30;
  return (
    <View style={styles.featIconWrap}>
      <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none">
        <Defs>
          <SvgGrad id="brandG" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={GRAD_BLUE} />
            <Stop offset="1" stopColor={GRAD_GREEN} />
          </SvgGrad>
        </Defs>
        {/* The Ionicons fallback — drawn as a foreground icon via gradient stroke */}
        {name === 'trophy' && (
          <Path
            d="M7 4h10v3a5 5 0 1 1-10 0V4zM5 6h2v1a7 7 0 0 0 4 6.93V18h-2a3 3 0 0 0-3 3h12a3 3 0 0 0-3-3h-2v-4.07A7 7 0 0 0 17 7V6h2v1a7 7 0 0 1-7 7 7 7 0 0 1-7-7V6z"
            stroke="url(#brandG)"
            strokeWidth={1.6}
            fill="none"
          />
        )}
        {name === 'star-medal' && (
          <>
            <Path
              d="M12 2l2.4 5 5.6.8-4 3.9.9 5.5L12 14.5 7.1 17.2l.9-5.5-4-3.9 5.6-.8L12 2z"
              stroke="url(#brandG)"
              strokeWidth={1.6}
              fill="none"
            />
          </>
        )}
        {name === 'brain' && (
          <Path
            d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 2.83A3 3 0 0 0 5 14a3 3 0 0 0 2 2.83V19a3 3 0 0 0 6 0v-2a3 3 0 0 0 6 0V14a3 3 0 0 0 1-2.17A3 3 0 0 0 18 9a3 3 0 0 0-3-3 3 3 0 0 0-3-3 3 3 0 0 0-3 1z"
            stroke="url(#brandG)"
            strokeWidth={1.5}
            fill="none"
          />
        )}
        {name === 'heart-pulse' && (
          <Path
            d="M3 12h3l2-3 3 6 2-4 2 2h6"
            stroke="url(#brandG)"
            strokeWidth={1.8}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {name === 'run' && (
          <Path
            d="M13 4a2 2 0 1 1 0-0.001M11 7l-3 3 1 4 4 1 1 4M16 14l4-2-1-3-2 1M9 21l3-4-2-3"
            stroke="url(#brandG)"
            strokeWidth={1.6}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {name === 'apple' && (
          <Path
            d="M12 5c-2 0-4 1-5 3-1 2-1 5 0 7 1 2 3 4 5 4s4-2 5-4c1-2 1-5 0-7-1-2-3-3-5-3zM12 5c0-1 1-2 2-3"
            stroke="url(#brandG)"
            strokeWidth={1.5}
            fill="none"
          />
        )}
        {name === 'bars' && (
          <Path
            d="M5 18V10M11 18V6M17 18v-7"
            stroke="url(#brandG)"
            strokeWidth={2.2}
            fill="none"
            strokeLinecap="round"
          />
        )}
        {name === 'trend' && (
          <Path
            d="M3 17l5-5 4 3 8-9M14 6h6v6"
            stroke="url(#brandG)"
            strokeWidth={1.8}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </Svg>
    </View>
  );
};

const FEATURES = [
  { icon: 'trophy', title: 'Sistema de progresso inteligente', desc: 'Análises avançadas e insights automáticos' },
  { icon: 'star-medal', title: 'Conquistas e streaks', desc: 'Mantenha a consistência e desbloqueie conquistas' },
  { icon: 'brain', title: 'IA que ajusta seus treinos', desc: 'Treinos personalizados que evoluem com você' },
  { icon: 'heart-pulse', title: 'Recovery tracking diário', desc: 'Monitore fadiga, recuperação muscular e prontidão' },
  { icon: 'run', title: 'Corridas com GPS', desc: 'Mapeie seus percursos e analise seu desempenho' },
  { icon: 'apple', title: 'Nutrição baseada em metas', desc: 'Macros, calorias, suplementos e hidratação' },
  { icon: 'bars', title: 'Estatísticas avançadas', desc: 'Gráficos detalhados de tudo que importa' },
  { icon: 'trend', title: 'Evolução física visível', desc: 'Acompanhe medidas corporais e composição' },
];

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
    <SafeScreen includeBottom>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Logo + brand */}
        <View style={styles.heroBlock}>
          <View style={styles.logoWrap}>
            <Image
              source={require('../assets/images/icon.png')}
              style={styles.logoImg}
              resizeMode="contain"
            />
          </View>
          <View style={styles.brandRow}>
            <Svg height={64} width={260}>
              <Defs>
                <SvgGrad id="labGradient" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#00B7FF" />
                  <Stop offset="1" stopColor="#00FFB3" />
                </SvgGrad>
              </Defs>
              <SvgText
                fill="#FFFFFF"
                fontSize={52}
                fontWeight="700"
                letterSpacing={-1.2}
                fontFamily={Platform.select({
                  ios: 'System',
                  android: 'sans-serif',
                  default: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
                })}
                x={0}
                y={50}
              >
                Vytha
              </SvgText>
              <SvgText
                fill="url(#labGradient)"
                fontSize={52}
                fontWeight="700"
                letterSpacing={-1.2}
                fontFamily={Platform.select({
                  ios: 'System',
                  android: 'sans-serif',
                  default: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
                })}
                x={150}
                y={50}
              >
                Lab
              </SvgText>
            </Svg>
          </View>
        </View>

        {/* Tagline */}
        <Text style={styles.tagline}>
          A Integração completa de
          {'\n'}
          <Text style={styles.taglineBlue}>performance</Text>
          <Text style={styles.taglineWhite}>, </Text>
          <Text style={styles.taglineBlue}>nutrição</Text>
          <Text style={styles.taglineWhite}> e </Text>
          <Text style={styles.taglineGreen}>saúde.</Text>
        </Text>

        {/* Features list */}
        <View style={styles.features}>
          {FEATURES.map((f) => (
            <View key={f.icon} style={styles.featureRow}>
              <FeatureIcon name={f.icon} />
              <View style={{ flex: 1 }}>
                <Text style={styles.featureTitle}>{f.title}</Text>
                <Text style={styles.featureDesc}>{f.desc}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Auth buttons */}
        <View style={styles.authBlock}>
          <GradientBorderButton
            colors={[GRAD_BLUE, GRAD_TEAL, GRAD_GREEN]}
            onPress={handleGoogleLogin}
            testID="google-login-btn"
          >
            <View style={styles.btnContent}>
              <View style={styles.googleIcon}>
                <Text style={styles.googleG}>G</Text>
              </View>
              <Text style={styles.btnLabel}>Entrar com Google</Text>
            </View>
          </GradientBorderButton>

          <View style={{ height: 12 }} />

          <View style={styles.appleOuter}>
            <TouchableOpacity
              testID="apple-login-btn"
              activeOpacity={0.8}
              onPress={handleAppleLogin}
              style={styles.btnInner}
            >
              <View style={styles.btnContent}>
                <Ionicons name="logo-apple" size={20} color="#FFFFFF" />
                <Text style={styles.btnLabel}>Entrar com Apple</Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* Footer */}
        <Text style={styles.everyDay}>EVERY DAY COUNTS.</Text>
        <View style={styles.legalRow}>
          <TouchableOpacity onPress={() => router.push('/privacy')} style={styles.privacyLink}>
            <Text style={styles.privacyText}>Privacidade</Text>
          </TouchableOpacity>
          <Text style={styles.legalDot}>•</Text>
          <TouchableOpacity onPress={() => router.push('/terms')} style={styles.privacyLink}>
            <Text style={styles.privacyText}>Termos de Uso</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#000000' },
  scrollContent: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 40 },

  // Hero
  heroBlock: { alignItems: 'center', marginBottom: 12 },
  logoWrap: {
    width: 140,
    height: 140,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImg: { width: 130, height: 130 },
  brandRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 4 },
  brandWhite: {
    fontSize: 52,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -1.2,
  },

  // Tagline
  tagline: {
    fontSize: 19,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
    lineHeight: 26,
    marginTop: 14,
    marginBottom: 28,
    letterSpacing: -0.3,
  },
  taglineWhite: { color: '#FFFFFF' },
  taglineBlue: { color: GRAD_TEAL, fontWeight: '800' },
  taglineGreen: { color: GRAD_GREEN, fontWeight: '800' },

  // Features
  features: { gap: 16, marginBottom: 28 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  featIconWrap: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTitle: { fontSize: 15, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.2 },
  featureDesc: { fontSize: 12, fontWeight: '500', color: '#A1A1AA', marginTop: 2, lineHeight: 16 },

  // Buttons
  authBlock: { gap: 0, marginTop: 8, marginBottom: 28 },
  btnOuter: {
    borderRadius: 14,
    padding: 1.5,
  },
  btnInner: {
    backgroundColor: '#000000',
    borderRadius: 13,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnContent: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  btnLabel: { fontSize: 16, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.2 },
  googleIcon: {
    width: 22,
    height: 22,
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleG: { fontSize: 14, fontWeight: '900', color: '#EA4335' },
  appleOuter: {
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#3F3F46',
  },

  // Footer
  everyDay: {
    fontSize: 11,
    color: '#71717A',
    fontWeight: '700',
    letterSpacing: 4,
    textAlign: 'center',
    marginTop: 8,
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: 14,
  },
  legalDot: { fontSize: 12, color: '#52525B', paddingHorizontal: 2 },
  privacyLink: { paddingVertical: 6, paddingHorizontal: 8 },
  privacyText: { fontSize: 12, color: '#A1A1AA', fontWeight: '500', textDecorationLine: 'underline' },
});
