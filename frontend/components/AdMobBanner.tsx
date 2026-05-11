/**
 * VythaLab — AdMob Banner (stub).
 *
 * IMPORTANTE: Este é um STUB visual. A integração real com Google
 * AdMob (`react-native-google-mobile-ads`) requer build nativo
 * (EAS Build), portanto não pode ser testada via Expo Go ou web.
 *
 * Para finalizar:
 *   1. `npx expo install react-native-google-mobile-ads`
 *   2. Adicionar configuração no app.json:
 *      "react-native-google-mobile-ads": {
 *        "android_app_id": "ca-app-pub-XXX~XXX",
 *        "ios_app_id": "ca-app-pub-XXX~XXX"
 *      }
 *   3. Trocar este componente pela <BannerAd /> oficial.
 *   4. Pro users devem NÃO ver banner (já implementado aqui).
 *
 * Enquanto isso, este placeholder mostra um banner promovendo o Pro,
 * que abre o paywall ao tocar — gerando o mesmo CTA.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface Props {
  /** Esconder em telas onde o user já entrou no funil Pro */
  hide?: boolean;
}

export default function AdMobBanner({ hide }: Props) {
  const router = useRouter();
  const [isPro, setIsPro] = useState<boolean | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const token = await AsyncStorage.getItem('session_token');
        if (!token) {
          setIsPro(false);
          return;
        }
        const url = `${process.env.EXPO_PUBLIC_BACKEND_URL}/api/auth/me`;
        const r = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (r.ok) {
          const u = await r.json();
          setIsPro(Boolean(u?.is_pro || u?.subscription_tier === 'pro'));
        } else {
          setIsPro(false);
        }
      } catch {
        setIsPro(false);
      }
    })();
  }, []);

  // Pro users get no banner. Loading state: also hide to avoid flicker.
  if (hide || isPro === null || isPro) return null;

  return (
    <TouchableOpacity
      onPress={() => router.push('/paywall')}
      activeOpacity={0.85}
      testID="admob-banner"
      style={s.wrap}
    >
      <LinearGradient
        colors={['rgba(0,245,176,0.15)', 'rgba(14,165,233,0.08)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={s.adLabel}>
        <Text style={s.adLabelText}>Anúncio</Text>
      </View>

      <View style={s.row}>
        <View style={s.iconWrap}>
          <Ionicons name="star" size={20} color="#000" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>Seja livre de anúncios</Text>
          <Text style={s.sub}>Vire Pro e libere todas as features</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color="#00F5B0" />
      </View>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(0,245,176,0.30)',
    padding: 12,
    marginVertical: 8,
    backgroundColor: '#0A0A0A',
  },
  adLabel: {
    position: 'absolute',
    top: 6,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  adLabelText: { color: '#71717A', fontSize: 9, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#00F5B0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: '#FFF', fontSize: 14, fontWeight: '900', letterSpacing: -0.2 },
  sub: { color: '#A1A1AA', fontSize: 12, marginTop: 2 },
});
