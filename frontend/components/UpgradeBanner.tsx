import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../context/AuthContext';

const FIRST_OPEN_KEY = 'fitpulse_first_open_date';
const DISMISSED_KEY = 'fitpulse_upgrade_banner_dismissed';

export default function UpgradeBanner() {
  const router = useRouter();
  const { user } = useAuth();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!user || user.is_pro) {
      setShow(false);
      return;
    }
    (async () => {
      const dismissed = await AsyncStorage.getItem(DISMISSED_KEY);
      if (dismissed === '1') {
        setShow(false);
        return;
      }
      let firstOpen = await AsyncStorage.getItem(FIRST_OPEN_KEY);
      if (!firstOpen) {
        firstOpen = new Date().toISOString();
        await AsyncStorage.setItem(FIRST_OPEN_KEY, firstOpen);
      }
      const days = Math.floor(
        (Date.now() - new Date(firstOpen).getTime()) / (1000 * 60 * 60 * 24),
      );
      setShow(days >= 3);
    })();
  }, [user]);

  if (!show) return null;

  const dismiss = async () => {
    await AsyncStorage.setItem(DISMISSED_KEY, '1');
    setShow(false);
  };

  return (
    <TouchableOpacity
      style={styles.banner}
      onPress={() => router.push('/paywall')}
      activeOpacity={0.85}
    >
      <View style={styles.iconBox}>
        <Ionicons name="flash" size={18} color="#000000" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>Vá para o Pro</Text>
        <Text style={styles.sub}>IA ilimitada, gráficos completos e mais</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
      <TouchableOpacity onPress={dismiss} hitSlop={10} style={styles.close}>
        <Ionicons name="close" size={14} color="#71717A" />
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A0A0A',
    borderWidth: 1,
    borderColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginHorizontal: 20,
    marginBottom: 12,
    gap: 12,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  sub: { color: '#A1A1AA', fontSize: 11, marginTop: 2 },
  close: { position: 'absolute', top: 6, right: 6, padding: 2 },
});
