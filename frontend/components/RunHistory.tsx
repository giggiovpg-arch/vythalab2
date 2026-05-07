import { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import Svg, { Polyline, Rect, Circle } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ListSkeleton } from './Skeleton';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface RunPoint {
  lat: number;
  lng: number;
}

interface RunSession {
  run_id: string;
  date: string;
  distance_km: number;
  duration_seconds: number;
  avg_pace?: string;
  calories_burned?: number;
  route_points?: RunPoint[];
}

function formatDuration(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

function formatDate(d: string): string {
  try {
    const dt = new Date(d + 'T00:00:00');
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const yest = new Date(today);
    yest.setDate(yest.getDate() - 1);
    if (dt.getTime() === today.getTime()) return 'Hoje';
    if (dt.getTime() === yest.getTime()) return 'Ontem';
    return dt.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
  } catch {
    return d;
  }
}

interface MiniMapProps {
  points?: RunPoint[];
  distanceKm: number;
}

function MiniMap({ points, distanceKm }: MiniMapProps) {
  const W = 110;
  const H = 70;
  if (!points || points.length < 2) {
    // No GPS data — show a stylized placeholder
    return (
      <View style={styles.miniMapBox}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <Rect x={0} y={0} width={W} height={H} fill="#0F0F12" rx={8} />
          {/* dotted grid */}
          {Array.from({ length: 4 }).map((_, i) => (
            <Polyline
              key={`h-${i}`}
              points={`0,${i * 18} ${W},${i * 18}`}
              stroke="#1F1F22"
              strokeWidth={1}
              strokeDasharray="2,3"
            />
          ))}
          {Array.from({ length: 6 }).map((_, i) => (
            <Polyline
              key={`v-${i}`}
              points={`${i * 22},0 ${i * 22},${H}`}
              stroke="#1F1F22"
              strokeWidth={1}
              strokeDasharray="2,3"
            />
          ))}
          {/* fake gentle path representing the run */}
          <Polyline
            points="10,55 28,42 42,48 60,28 78,32 95,18"
            stroke="#FFFFFF"
            strokeWidth={2.5}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity={0.4}
          />
          <Circle cx={10} cy={55} r={3} fill="#22C55E" />
          <Circle cx={95} cy={18} r={3} fill="#EF4444" />
        </Svg>
      </View>
    );
  }
  // Real GPS path
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const latRange = maxLat - minLat || 0.001;
  const lngRange = maxLng - minLng || 0.001;
  const pad = 8;
  const projected = points.map((p) => {
    const x = pad + ((p.lng - minLng) / lngRange) * (W - 2 * pad);
    const y = pad + (1 - (p.lat - minLat) / latRange) * (H - 2 * pad);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const polyStr = projected.join(' ');
  const first = projected[0].split(',').map(parseFloat);
  const last = projected[projected.length - 1].split(',').map(parseFloat);
  return (
    <View style={styles.miniMapBox}>
      <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <Rect x={0} y={0} width={W} height={H} fill="#0F0F12" rx={8} />
        <Polyline
          points={polyStr}
          stroke="#FFFFFF"
          strokeWidth={2.5}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Circle cx={first[0]} cy={first[1]} r={3.5} fill="#22C55E" />
        <Circle cx={last[0]} cy={last[1]} r={3.5} fill="#EF4444" />
      </Svg>
    </View>
  );
}

export default function RunHistory() {
  const [runs, setRuns] = useState<RunSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/runs`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        const list: RunSession[] = Array.isArray(data) ? data : data.runs || [];
        // Newest first
        list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        setRuns(list);
      }
    } catch (e) {
      console.log('runs err', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const totalKm = runs.reduce((sum, r) => sum + (r.distance_km || 0), 0);
  const totalSec = runs.reduce((sum, r) => sum + (r.duration_seconds || 0), 0);

  if (loading) {
    return (
      <View style={{ paddingHorizontal: 20, paddingTop: 16 }}>
        <ListSkeleton rows={4} height={92} />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}
    >
      {/* Summary card */}
      <View style={styles.summaryCard}>
        <View style={styles.summaryItem}>
          <Text style={styles.sumValue}>{runs.length}</Text>
          <Text style={styles.sumLabel}>Corridas</Text>
        </View>
        <View style={styles.sumDivider} />
        <View style={styles.summaryItem}>
          <Text style={styles.sumValue}>{totalKm.toFixed(1)}</Text>
          <Text style={styles.sumLabel}>km totais</Text>
        </View>
        <View style={styles.sumDivider} />
        <View style={styles.summaryItem}>
          <Text style={styles.sumValue}>{formatDuration(totalSec)}</Text>
          <Text style={styles.sumLabel}>Tempo total</Text>
        </View>
      </View>

      {runs.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="walk-outline" size={48} color="#27272A" />
          <Text style={styles.emptyTitle}>Nenhuma corrida ainda</Text>
          <Text style={styles.emptySub}>Comece sua primeira corrida na aba "Iniciar"!</Text>
        </View>
      ) : (
        runs.map((run) => (
          <View key={run.run_id} style={styles.card} testID={`run-card-${run.run_id}`}>
            <MiniMap points={run.route_points} distanceKm={run.distance_km} />
            <View style={styles.cardBody}>
              <Text style={styles.cardDate}>{formatDate(run.date)}</Text>
              <View style={styles.cardStats}>
                <View>
                  <Text style={styles.statBig}>{(run.distance_km || 0).toFixed(2)}</Text>
                  <Text style={styles.statLbl}>km</Text>
                </View>
                <View>
                  <Text style={styles.statBig}>{formatDuration(run.duration_seconds || 0)}</Text>
                  <Text style={styles.statLbl}>tempo</Text>
                </View>
                <View>
                  <Text style={styles.statBig}>{run.avg_pace || '—'}</Text>
                  <Text style={styles.statLbl}>pace</Text>
                </View>
              </View>
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: 80 },
  scroll: { padding: 16, paddingBottom: 32, gap: 10 },

  summaryCard: {
    flexDirection: 'row',
    backgroundColor: '#0A0A0A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1F1F22',
    padding: 16,
    marginBottom: 8,
  },
  summaryItem: { flex: 1, alignItems: 'center' },
  sumDivider: { width: 1, backgroundColor: '#1F1F22' },
  sumValue: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', letterSpacing: -0.5 },
  sumLabel: { color: '#71717A', fontSize: 10, marginTop: 4, fontWeight: '600', textTransform: 'uppercase' },

  card: {
    flexDirection: 'row',
    backgroundColor: '#0A0A0A',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1F1F22',
    padding: 12,
    gap: 12,
    alignItems: 'center',
  },
  miniMapBox: {
    width: 110,
    height: 70,
    borderRadius: 8,
    overflow: 'hidden',
  },
  cardBody: { flex: 1 },
  cardDate: { color: '#A1A1AA', fontSize: 11, fontWeight: '700', marginBottom: 6, letterSpacing: 0.5, textTransform: 'uppercase' },
  cardStats: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  statBig: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  statLbl: { color: '#71717A', fontSize: 9, fontWeight: '600' },

  empty: { alignItems: 'center', paddingTop: 60, gap: 8 },
  emptyTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  emptySub: { color: '#71717A', fontSize: 13 },
});
