import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Share, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import SafeScreen from '../components/SafeScreen';
import { ListSkeleton } from '../components/Skeleton';
import { haptic } from '../lib/haptic';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Stats { workouts: number; total_volume_kg: number; avg_kcal: number; avg_protein: number; avg_carbs: number; avg_fat: number; days_logged_food: number; }
interface Summary { week_start: string; week_end: string; current: Stats; previous: Stats; deltas: any; top_prs: any[]; total_prs: number; }

export default function WeeklySummaryScreen() {
  const router = useRouter();
  const [data, setData] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { (async () => {
    try { const t = await AsyncStorage.getItem('session_token'); const r = await fetch(`${BACKEND_URL}/api/insights/weekly-summary`, { headers: { Authorization: `Bearer ${t}` } }); if (r.ok) setData(await r.json()); } catch {}
    setLoading(false);
  })(); }, []);

  const share = async () => {
    if (!data) return;
    haptic.success();
    const c = data.current;
    const txt = `💪 Minha semana no VythaLab\n\n• ${c.workouts} treinos\n• ${c.total_volume_kg}t volume total\n• ${c.avg_kcal} kcal média/dia\n• ${c.avg_protein}g protína média\n${data.total_prs > 0 ? `\n🏆 ${data.total_prs} novos PRs!` : ''}\n\n#VythaLab`;
    try {
      if (Platform.OS === 'web') {
        if ((navigator as any).share) await (navigator as any).share({ text: txt });
        else { await navigator.clipboard.writeText(txt); alert('Copiado!'); }
      } else { await Share.share({ message: txt }); }
    } catch {}
  };

  const renderDelta = (val: number, suffix = '') => {
    if (val === 0) return null;
    const up = val > 0;
    return <Text style={[styles.delta, up ? styles.up : styles.down]}>{up ? '↑' : '↓'} {Math.abs(val)}{suffix}</Text>;
  };

  return (
    <SafeScreen>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}><Ionicons name="chevron-back" size={24} color="#FFF" /></TouchableOpacity>
        <Text style={styles.title}>Resumo Semanal</Text>
        <View style={{ width: 32 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 80 }}>
        {loading ? (
          <ListSkeleton rows={3} height={120} />
        ) : !data ? (
          <Text style={styles.empty}>Sem dados desta semana ainda.</Text>
        ) : (
          <View style={styles.card}>
            <View style={styles.head}>
              <View style={{ flex: 1 }}>
                <Text style={styles.headTitle}>Semana excelente!</Text>
                <Text style={styles.headSub}>{data.week_start} a {data.week_end}</Text>
              </View>
              <Text style={styles.emoji}>🏆</Text>
            </View>

            <View style={styles.statGrid}>
              <View style={styles.statBox}>
                <Text style={styles.statNum}>{data.current.workouts}</Text>
                <Text style={styles.statLab}>Treinos</Text>
                {renderDelta(data.deltas.workouts)}
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statNum}>{(data.current.total_volume_kg / 1000).toFixed(1)}t</Text>
                <Text style={styles.statLab}>Volume</Text>
                {renderDelta(data.deltas.volume_pct, '%')}
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statNum}>{Math.round(data.current.avg_kcal)}</Text>
                <Text style={styles.statLab}>Kcal/dia</Text>
                {renderDelta(data.deltas.kcal_pct, '%')}
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statNum}>{Math.round(data.current.avg_protein)}g</Text>
                <Text style={styles.statLab}>Prot/dia</Text>
                {renderDelta(data.deltas.protein_pct, '%')}
              </View>
            </View>

            {data.top_prs.length > 0 && (
              <View style={styles.prList}>
                <Text style={styles.prTitle}>🏆 Recordes da Semana</Text>
                {data.top_prs.map((pr, i) => (
                  <View key={i} style={styles.prItem}>
                    <Text style={styles.prText}><Text style={{ fontWeight: '800', color: '#FFF' }}>{pr.exercise_name}</Text> {pr.weight && pr.reps ? `· ${pr.weight}kg × ${pr.reps}` : ''}</Text>
                  </View>
                ))}
              </View>
            )}

            <TouchableOpacity testID="share-summary-btn" style={styles.shareBtn} onPress={share}>
              <Ionicons name="share-social" size={16} color="#000" />
              <Text style={styles.shareText}>Compartilhar nos Stories</Text>
            </TouchableOpacity>
          </View>
        )}
        <Text style={styles.footer}>VythaLab · Resumo Automático Semanal</Text>
      </ScrollView>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#1F1F22' },
  backBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800', color: '#FFF' },
  empty: { color: '#A1A1AA', textAlign: 'center', padding: 40 },
  card: { backgroundColor: '#0a0a0a', borderColor: '#27272A', borderWidth: 1, borderRadius: 16, padding: 18 },
  head: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 16 },
  headTitle: { fontSize: 22, fontWeight: '900', color: '#FFF', letterSpacing: -0.4 },
  headSub: { fontSize: 12, color: '#A1A1AA', marginTop: 4 },
  emoji: { fontSize: 36 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statBox: { flexBasis: '48%', flexGrow: 1, backgroundColor: '#000', borderColor: '#1F1F22', borderWidth: 1, borderRadius: 10, padding: 12 },
  statNum: { fontSize: 22, fontWeight: '900', color: '#FFF', letterSpacing: -0.5 },
  statLab: { fontSize: 10, color: '#71717A', textTransform: 'uppercase', fontWeight: '700', marginTop: 2 },
  delta: { fontSize: 11, fontWeight: '700', marginTop: 4 },
  up: { color: '#10B981' },
  down: { color: '#EF4444' },
  prList: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#1F1F22' },
  prTitle: { fontSize: 11, color: '#FBBF24', fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 },
  prItem: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  prText: { color: '#D4D4D8', fontSize: 13, flex: 1 },
  shareBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FFF', paddingVertical: 12, borderRadius: 10, marginTop: 16 },
  shareText: { color: '#000', fontWeight: '800', fontSize: 13 },
  footer: { textAlign: 'center', color: '#52525B', fontSize: 11, marginTop: 16 },
});
