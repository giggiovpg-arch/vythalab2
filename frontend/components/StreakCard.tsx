import { useState, useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface StreakData { current_streak: number; best_streak: number; trained_today: boolean; last_7_days: boolean[]; }

export default function StreakCard() {
  const [data, setData] = useState<StreakData | null>(null);
  useEffect(() => { (async () => { try { const t = await AsyncStorage.getItem('session_token'); const r = await fetch(`${BACKEND_URL}/api/streak`, { headers: { Authorization: `Bearer ${t}` } }); if (r.ok) setData(await r.json()); } catch {} })(); }, []);
  if (!data || data.current_streak === 0) return null;
  const days = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
  const messageNew = data.current_streak >= data.best_streak;
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Text style={styles.fire}>🔥</Text>
        <View style={styles.info}>
          <View style={styles.numRow}>
            <Text style={styles.num}>{data.current_streak}</Text>
            <Text style={styles.label}>dias seguidos</Text>
          </View>
          <Text style={styles.best}>{messageNew ? '🏆 Novo recorde!' : `Sua melhor: ${data.best_streak} dias`}</Text>
        </View>
      </View>
      <View style={styles.dots}>
        {data.last_7_days.map((on, i) => (
          <View key={i} style={[styles.dot, on && styles.dotOn]}>
            <Text style={[styles.dotLab, on && { color: '#000' }]}>{days[i]}</Text>
          </View>
        ))}
      </View>
      {!data.trained_today && data.current_streak > 0 && (
        <Text style={styles.warning}>⚠️ Treine hoje para não perder a sequência</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#1a0e08', borderColor: 'rgba(245,158,11,0.3)', borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fire: { fontSize: 28 },
  info: { flex: 1 },
  numRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  num: { fontSize: 32, fontWeight: '900', color: '#F59E0B', letterSpacing: -1 },
  label: { fontSize: 13, color: '#FFF', fontWeight: '600' },
  best: { fontSize: 11, color: '#A1A1AA', fontWeight: '600', marginTop: 2 },
  dots: { flexDirection: 'row', gap: 4, marginTop: 12 },
  dot: { flex: 1, height: 24, borderRadius: 6, backgroundColor: '#27272A', alignItems: 'center', justifyContent: 'center' },
  dotOn: { backgroundColor: '#F59E0B' },
  dotLab: { fontSize: 9, fontWeight: '800', color: '#71717A' },
  warning: { fontSize: 11, color: '#FBBF24', marginTop: 8, fontWeight: '600' },
});
