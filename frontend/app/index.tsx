import { View, Text, StyleSheet, TouchableOpacity, Platform, Image, Alert } from 'react-native';
import SafeScreen from '../components/SafeScreen';
import { useRouter } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

// Brand gradient (left → right)
const GRAD_BLUE = '#2C7BFF';
const GRAD_TEAL = '#22C7FF';
const GRAD_GREEN = '#22E59A';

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
      <View style={styles.container}>
        {/* Hero artwork — fills available space above the auth buttons */}
        <Image
          source={require('../assets/images/vythalab-login-bg.png')}
          style={styles.hero}
          resizeMode="contain"
        />

        {/* Auth + footer block */}
        <View style={styles.bottomBlock}>
          {/* Google button — gradient border */}
          <LinearGradient
            colors={[GRAD_BLUE, GRAD_TEAL, GRAD_GREEN]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.btnOuter}
          >
            <TouchableOpacity
              testID="google-login-btn"
              activeOpacity={0.8}
              onPress={handleGoogleLogin}
              style={styles.btnInner}
            >
              <View style={styles.btnContent}>
                <View style={styles.googleIcon}>
                  <Text style={styles.googleG}>G</Text>
                </View>
                <Text style={styles.btnLabel}>Entrar com Google</Text>
              </View>
            </TouchableOpacity>
          </LinearGradient>

          {/* Apple button — neutral border */}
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

          {/* Privacy & Terms */}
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
  // Hero artwork: takes all the vertical space above the bottom block.
  // Image is 853×1844 (aspect ≈ 0.46) — using `contain` keeps everything
  // visible without cropping the "EVERY DAY COUNTS." line.
  hero: {
    flex: 1,
    width: '100%',
  },
  // Bottom block — fixed footer area for buttons + legal links.
  bottomBlock: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 12,
  },
  // Google gradient-border button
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
  btnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  btnLabel: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  googleIcon: {
    width: 22,
    height: 22,
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleG: {
    fontSize: 14,
    fontWeight: '900',
    color: '#EA4335',
  },
  // Apple neutral-border button
  appleOuter: {
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#3F3F46',
  },
  // Legal links
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: 4,
  },
  legalDot: {
    fontSize: 12,
    color: '#52525B',
    paddingHorizontal: 2,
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
});
