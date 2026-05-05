import { View, Text, StyleSheet, ScrollView,  TouchableOpacity, Dimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useState, useEffect } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Polyline, Line, Circle } from 'react-native-svg';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;
const CHART_W = Dimensions.get('window').width - 80;
const CHART_H = 160;

interface HistoryEntry {
  date: string;
  sets: number;
  max_weight: number;
  total_volume: number;
  best_set: string;
}

export default function ExerciseHistoryScreen() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const exerciseName = (params.name as string) || 'Exercício';

  useEffect(() => {
    fetchHistory();
  }, []);

  const fetchHistory = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/exercise-history/${encodeURIComponent(exerciseName)}`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (res.ok) setHistory(await res.json());
    } catch (e) { console.log(e); }
    setLoading(false);
  };

  const maxWeight = history.length > 0 ? Math.max(...history.map(h => h.max_weight)) : 0;
  const maxVolume = history.length > 0 ? Math.max(...history.map(h => h.total_volume)) : 0;

  const weightPoints = history.length > 1
    ? history.map((h, i) => {
        const x = (i / (history.length - 1)) * CHART_W;
        const y = CHART_H - 20 - ((h.max_weight / (maxWeight || 1)) * (CHART_H - 40));
        return `${x},${y}`;
      }).join(' ')
    : '';

  const volumePoints = history.length > 1
    ? history.map((h, i) => {
        const x = (i / (history.length - 1)) * CHART_W;
        const y = CHART_H - 20 - ((h.total_volume / (maxVolume || 1)) * (CHART_H - 40));
        return `${x},${y}`;
      }).join(' ')
    : '';

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity testID="history-back-btn" onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={24} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{exerciseName}</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {/* PR Banner */}
        {maxWeight > 0 && (
          <View style={styles.prBanner}>
            <Ionicons name="trophy" size={20} color="#000" />
            <Text style={styles.prText}>PR: {maxWeight}kg</Text>
          </View>
        )}

        {/* Weight Progression Chart */}
        {history.length > 1 && (
          <View style={styles.chartCard}>
            <Text style={styles.chartTitle}>Progressão de Peso (kg)</Text>
            <Svg width={CHART_W} height={CHART_H}>
              <Line x1="0" y1={CHART_H - 20} x2={CHART_W} y2={CHART_H - 20} stroke="#27272A" strokeWidth="1" />
              <Line x1="0" y1={(CHART_H - 20) / 2} x2={CHART_W} y2={(CHART_H - 20) / 2} stroke="#27272A" strokeWidth="0.5" strokeDasharray="4,4" />
              <Polyline points={weightPoints} fill="none" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              {history.map((h, i) => {
                const x = (i / (history.length - 1)) * CHART_W;
                const y = CHART_H - 20 - ((h.max_weight / (maxWeight || 1)) * (CHART_H - 40));
                return <Circle key={i} cx={x} cy={y} r={4} fill="#FFFFFF" />;
              })}
            </Svg>
            <View style={styles.chartLabels}>
              <Text style={styles.chartLabel}>{history[0]?.date.slice(5)}</Text>
              <Text style={styles.chartLabel}>{history[history.length - 1]?.date.slice(5)}</Text>
            </View>
          </View>
        )}

        {/* Volume Progression Chart */}
        {history.length > 1 && (
          <View style={styles.chartCard}>
            <Text style={styles.chartTitle}>Volume Total (kg)</Text>
            <Svg width={CHART_W} height={CHART_H}>
              <Line x1="0" y1={CHART_H - 20} x2={CHART_W} y2={CHART_H - 20} stroke="#27272A" strokeWidth="1" />
              <Polyline points={volumePoints} fill="none" stroke="#A1A1AA" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              {history.map((h, i) => {
                const x = (i / (history.length - 1)) * CHART_W;
                const y = CHART_H - 20 - ((h.total_volume / (maxVolume || 1)) * (CHART_H - 40));
                return <Circle key={i} cx={x} cy={y} r={3} fill="#A1A1AA" />;
              })}
            </Svg>
            <View style={styles.chartLabels}>
              <Text style={styles.chartLabel}>{history[0]?.date.slice(5)}</Text>
              <Text style={styles.chartLabel}>{history[history.length - 1]?.date.slice(5)}</Text>
            </View>
          </View>
        )}

        {/* History List */}
        <Text style={styles.sectionTitle}>Histórico</Text>
        {history.length === 0 && !loading && (
          <View style={styles.empty}>
            <Ionicons name="barbell-outline" size={32} color="#27272A" />
            <Text style={styles.emptyText}>Nenhum registro encontrado</Text>
          </View>
        )}
        {history.map((entry, i) => (
          <View key={i} style={styles.historyRow}>
            <View style={styles.historyDate}>
              <Text style={styles.dateText}>{entry.date.slice(5)}</Text>
            </View>
            <View style={styles.historyDetails}>
              <Text style={styles.bestSetText}>{entry.best_set}</Text>
              <Text style={styles.detailText}>{entry.sets} séries • {Math.round(entry.total_volume)}kg vol</Text>
            </View>
            {entry.max_weight === maxWeight && maxWeight > 0 && (
              <View style={styles.prTag}>
                <Text style={styles.prTagText}>PR</Text>
              </View>
            )}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#27272A' },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#FFF', flex: 1, textAlign: 'center', marginHorizontal: 8 },
  scroll: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 100 },
  prBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FFFFFF', borderRadius: 12, paddingVertical: 12, marginBottom: 20 },
  prText: { fontSize: 16, fontWeight: '800', color: '#000' },
  chartCard: { backgroundColor: '#0A0A0A', borderRadius: 14, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: '#27272A' },
  chartTitle: { fontSize: 12, color: '#71717A', fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 },
  chartLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  chartLabel: { fontSize: 10, color: '#71717A' },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#FFF', marginBottom: 12, marginTop: 8 },
  empty: { alignItems: 'center', paddingVertical: 40, gap: 8 },
  emptyText: { fontSize: 13, color: '#71717A' },
  historyRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0A0A0A', borderRadius: 10, padding: 12, marginBottom: 6, borderWidth: 1, borderColor: '#27272A' },
  historyDate: { width: 50, marginRight: 12 },
  dateText: { fontSize: 12, color: '#71717A', fontWeight: '600' },
  historyDetails: { flex: 1 },
  bestSetText: { fontSize: 15, fontWeight: '700', color: '#FFF' },
  detailText: { fontSize: 11, color: '#71717A', marginTop: 2 },
  prTag: { backgroundColor: '#FFFFFF', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  prTagText: { fontSize: 10, fontWeight: '800', color: '#000' },
});
