import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import SafeScreen from '../components/SafeScreen';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Bucket { id: string; label: string; icon: string; range: string; count: number; percent: number; avg_volume_kg: number; avg_duration_min: number; }
interface DayInfo { day: string; count: number; avg_volume_kg: number; }

export default function TrainingTimeScreen() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [weeks, setWeeks] = useState(8);

  const fetchData = async (w: number) => {
    setLoading(true);
    try {
      const t = await AsyncStorage.getItem('session_token');
      const r = await fetch(`${BACKEND_URL}/api/insights/training-time?weeks=${w}`, { headers: { Authorization: `Bearer ${t}` } });
      if (r.ok) setData(await r.json());
    } catch {}
    setLoading(false);
  };

  useEffect(() => { fetchData(weeks); }, [weeks]);

  // Heatmap intensity: how dark/bright a cell is
  const getIntensity = (count: number, max: number) => {
    if (count === 0) return 0;
    if (max === 0) return 0;
    return Math.min(0.15 + (count / max) * 0.85, 1);
  };

  const days = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

  // Compute heatmap max count
  let heatmapMax = 0;
  if (data?.heatmap) {
    Object.values(data.heatmap).forEach((row: any) => {
      Object.values(row).forEach((v: any) => { heatmapMax = Math.max(heatmapMax, v as number); });
    });
  }

  return (
    <SafeScreen>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.title}>Análise de Horário</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 80 }}>
        {/* Period selector */}
        <View style={styles.periodRow}>
          {[4, 8, 12, 26].map((w) => (
            <TouchableOpacity
              key={w}
              testID={`weeks-${w}`}
              style={[styles.periodPill, weeks === w && styles.periodPillActive]}
              onPress={() => setWeeks(w)}
            >
              <Text style={[styles.periodText, weeks === w && styles.periodTextActive]}>{w}sem</Text>
            </TouchableOpacity>
          ))}
        </View>

        {loading ? (
          <View style={{ padding: 40, alignItems: 'center' }}>
            <ActivityIndicator color="#FFF" />
          </View>
        ) : !data || data.insufficient_data ? (
          <View style={styles.empty}>
            <Text style={styles.emptyEmoji}>⏰</Text>
            <Text style={styles.emptyTitle}>Sem dados ainda</Text>
            <Text style={styles.emptyDesc}>{data?.reason || 'Conclua treinos para ver sua análise de horários.'}</Text>
          </View>
        ) : (
          <>
            {/* Suggestion banner */}
            <View style={styles.banner}>
              <View style={styles.bannerHead}>
                <Text style={styles.bannerEmoji}>💡</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.bannerTitle}>Análise Inteligente</Text>
                  <Text style={styles.bannerSub}>{data.total_sessions} treinos analisados nas últimas {data.weeks_analyzed} semanas</Text>
                </View>
              </View>
              <Text style={styles.bannerBody}>{data.suggestion}</Text>
            </View>

            {/* Top stats grid */}
            <View style={styles.statsRow}>
              <View style={styles.statBox}>
                <Text style={styles.statEmoji}>{data.most_frequent_bucket.icon}</Text>
                <Text style={styles.statLabel}>HORÁRIO MAIS FREQUENTE</Text>
                <Text style={styles.statValue}>{data.most_frequent_bucket.label}</Text>
                <Text style={styles.statSub}>{data.most_frequent_bucket.percent}% dos treinos</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statEmoji}>🏆</Text>
                <Text style={styles.statLabel}>MELHOR PERFORMANCE</Text>
                <Text style={styles.statValue}>{data.best_volume_bucket.label}</Text>
                <Text style={styles.statSub}>{data.best_volume_bucket.avg_volume_kg}kg/treino</Text>
              </View>
            </View>

            <View style={styles.statsRow}>
              <View style={styles.statBox}>
                <Text style={styles.statEmoji}>📅</Text>
                <Text style={styles.statLabel}>MELHOR DIA</Text>
                <Text style={styles.statValue}>{data.best_day.day}</Text>
                <Text style={styles.statSub}>{data.best_day.count} treinos</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statEmoji}>🎯</Text>
                <Text style={styles.statLabel}>CONSISTÊNCIA</Text>
                <Text style={styles.statValue}>{data.consistency_percent}%</Text>
                <Text style={styles.statSub}>no horário preferido</Text>
              </View>
            </View>

            {/* Buckets breakdown */}
            <Text style={styles.section}>Distribuição por Período</Text>
            {data.buckets.map((b: Bucket) => (
              <View key={b.id} style={styles.bucketCard}>
                <View style={styles.bucketHead}>
                  <Text style={styles.bucketIcon}>{b.icon}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bucketLabel}>{b.label}</Text>
                    <Text style={styles.bucketRange}>{b.range}</Text>
                  </View>
                  <View style={styles.bucketStats}>
                    <Text style={styles.bucketCount}>{b.count}</Text>
                    <Text style={styles.bucketCountLab}>treinos</Text>
                  </View>
                </View>
                {b.count > 0 && (
                  <>
                    <View style={styles.bucketBar}>
                      <View style={[styles.bucketBarFill, { width: `${b.percent}%` }]} />
                    </View>
                    <View style={styles.bucketMicroRow}>
                      <Text style={styles.bucketMicro}>📊 {b.avg_volume_kg}kg médio</Text>
                      {b.avg_duration_min > 0 && <Text style={styles.bucketMicro}>⏱️ {b.avg_duration_min}min</Text>}
                      <Text style={styles.bucketMicro}>{b.percent}%</Text>
                    </View>
                  </>
                )}
              </View>
            ))}

            {/* Heatmap */}
            <Text style={styles.section}>Mapa de Calor (Dia × Período)</Text>
            <View style={styles.heatBox}>
              <View style={styles.heatRow}>
                <View style={styles.heatLabel} />
                {days.map((d) => (
                  <View key={d} style={styles.heatHeader}><Text style={styles.heatHeaderText}>{d}</Text></View>
                ))}
              </View>
              {data.buckets.map((b: Bucket) => (
                <View key={b.id} style={styles.heatRow}>
                  <View style={styles.heatLabel}>
                    <Text style={styles.heatLabelEmoji}>{b.icon}</Text>
                  </View>
                  {days.map((d) => {
                    const count = data.heatmap[b.id]?.[d] || 0;
                    const intensity = getIntensity(count, heatmapMax);
                    return (
                      <View
                        key={d}
                        style={[
                          styles.heatCell,
                          { backgroundColor: count === 0 ? '#0a0a0a' : `rgba(255, 212, 0, ${intensity})` },
                        ]}
                      >
                        {count > 0 && <Text style={styles.heatCellText}>{count}</Text>}
                      </View>
                    );
                  })}
                </View>
              ))}
              <View style={styles.heatLegend}>
                <Text style={styles.heatLegendText}>Menos</Text>
                <View style={[styles.heatLegendCell, { backgroundColor: '#0a0a0a' }]} />
                <View style={[styles.heatLegendCell, { backgroundColor: 'rgba(255,212,0,0.3)' }]} />
                <View style={[styles.heatLegendCell, { backgroundColor: 'rgba(255,212,0,0.6)' }]} />
                <View style={[styles.heatLegendCell, { backgroundColor: 'rgba(255,212,0,1)' }]} />
                <Text style={styles.heatLegendText}>Mais</Text>
              </View>
            </View>

            {data.peak_hour !== null && (
              <View style={styles.peakBox}>
                <Ionicons name="time" size={16} color="#FBBF24" />
                <Text style={styles.peakText}>Hora pico: {String(data.peak_hour).padStart(2, '0')}h00</Text>
              </View>
            )}

            <Text style={styles.tzNote}>ⓘ Horários convertidos para fuso de Brasília (UTC-3)</Text>
          </>
        )}
      </ScrollView>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: '#1F1F22' },
  backBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '800', color: '#FFF' },
  periodRow: { flexDirection: 'row', gap: 6, marginBottom: 14 },
  periodPill: { flex: 1, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0a0a0a', alignItems: 'center' },
  periodPillActive: { backgroundColor: '#FFF', borderColor: '#FFF' },
  periodText: { color: '#A1A1AA', fontSize: 12, fontWeight: '700' },
  periodTextActive: { color: '#000' },
  empty: { padding: 50, alignItems: 'center', gap: 8 },
  emptyEmoji: { fontSize: 56 },
  emptyTitle: { color: '#FFF', fontSize: 17, fontWeight: '800' },
  emptyDesc: { color: '#A1A1AA', fontSize: 13, textAlign: 'center' },
  banner: { backgroundColor: '#1a1a0a', borderColor: 'rgba(251,191,36,0.3)', borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 14 },
  bannerHead: { flexDirection: 'row', gap: 10, marginBottom: 10, alignItems: 'center' },
  bannerEmoji: { fontSize: 22 },
  bannerTitle: { color: '#FFF', fontSize: 14, fontWeight: '900' },
  bannerSub: { color: '#FBBF24', fontSize: 11, fontWeight: '700', marginTop: 2 },
  bannerBody: { color: '#FEF3C7', fontSize: 13, lineHeight: 19 },
  statsRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  statBox: { flex: 1, backgroundColor: '#0a0a0a', borderColor: '#27272A', borderWidth: 1, borderRadius: 12, padding: 12, alignItems: 'center' },
  statEmoji: { fontSize: 22, marginBottom: 4 },
  statLabel: { color: '#71717A', fontSize: 9, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, textAlign: 'center' },
  statValue: { color: '#FFF', fontSize: 18, fontWeight: '900', marginTop: 4 },
  statSub: { color: '#A1A1AA', fontSize: 10, fontWeight: '600', marginTop: 2, textAlign: 'center' },
  section: { color: '#FFF', fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 18, marginBottom: 10 },
  bucketCard: { backgroundColor: '#0a0a0a', borderColor: '#1F1F22', borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 8 },
  bucketHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bucketIcon: { fontSize: 26 },
  bucketLabel: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  bucketRange: { color: '#71717A', fontSize: 11, fontWeight: '600' },
  bucketStats: { alignItems: 'flex-end' },
  bucketCount: { color: '#FFF', fontSize: 20, fontWeight: '900' },
  bucketCountLab: { color: '#71717A', fontSize: 9, textTransform: 'uppercase', fontWeight: '700' },
  bucketBar: { height: 5, backgroundColor: '#1F1F22', borderRadius: 3, overflow: 'hidden', marginTop: 10 },
  bucketBarFill: { height: '100%', backgroundColor: '#FFD400', borderRadius: 3 },
  bucketMicroRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  bucketMicro: { color: '#A1A1AA', fontSize: 10, fontWeight: '600' },
  heatBox: { backgroundColor: '#0a0a0a', borderColor: '#1F1F22', borderWidth: 1, borderRadius: 12, padding: 10, marginBottom: 10 },
  heatRow: { flexDirection: 'row', gap: 4, marginBottom: 4 },
  heatLabel: { width: 28, alignItems: 'center', justifyContent: 'center' },
  heatLabelEmoji: { fontSize: 16 },
  heatHeader: { flex: 1, alignItems: 'center', paddingVertical: 4 },
  heatHeaderText: { color: '#71717A', fontSize: 9, fontWeight: '800' },
  heatCell: { flex: 1, height: 28, borderRadius: 4, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#1F1F22' },
  heatCellText: { color: '#000', fontSize: 10, fontWeight: '900' },
  heatLegend: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8, justifyContent: 'center' },
  heatLegendText: { color: '#71717A', fontSize: 9, fontWeight: '700' },
  heatLegendCell: { width: 14, height: 14, borderRadius: 3, borderWidth: 1, borderColor: '#1F1F22' },
  peakBox: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10, backgroundColor: '#1a1a0a', borderColor: 'rgba(251,191,36,0.3)', borderWidth: 1, borderRadius: 8, marginTop: 4 },
  peakText: { color: '#FEF3C7', fontSize: 12, fontWeight: '700' },
  tzNote: { color: '#52525B', fontSize: 10, textAlign: 'center', marginTop: 14, fontStyle: 'italic' },
});
