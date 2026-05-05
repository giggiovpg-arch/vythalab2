import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Dimensions } from 'react-native';
import SafeScreen from '../../components/SafeScreen';
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';

import Svg, { Polyline, Rect, Text as SvgText, Line } from 'react-native-svg';
import MuscleHeatmap from '../../components/MuscleHeatmap';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;
const CHART_WIDTH = Dimensions.get('window').width - 72;
const CHART_HEIGHT = 140;

interface DataPoint {
  date: string;
  value: number;
}

function MiniChart({ data, color = '#FFFFFF', label }: { data: DataPoint[], color?: string, label: string }) {
  const hasData = data && data.length > 0 && data.some(d => d.value > 0);
  const maxVal = hasData ? Math.max(...data.map(d => d.value), 1) : 100;
  const displayData = data && data.length > 0 ? data : [];

  const points = displayData.length > 1
    ? displayData.map((d, i) => {
        const x = (i / Math.max(displayData.length - 1, 1)) * CHART_WIDTH;
        const y = CHART_HEIGHT - 24 - ((d.value / maxVal) * (CHART_HEIGHT - 44));
        return `${x},${y}`;
      }).join(' ')
    : '';

  return (
    <View style={chartStyles.container}>
      <View style={chartStyles.header}>
        <Text style={chartStyles.label}>{label}</Text>
        <Text style={chartStyles.currentVal}>{hasData ? Math.round(displayData[displayData.length - 1]?.value || 0) : '—'}</Text>
      </View>
      <Svg width={CHART_WIDTH} height={CHART_HEIGHT}>
        {/* Y-axis labels */}
        <SvgText x="0" y="14" fill="#71717A" fontSize="9">{Math.round(maxVal)}</SvgText>
        <SvgText x="0" y={CHART_HEIGHT / 2} fill="#71717A" fontSize="9">{Math.round(maxVal / 2)}</SvgText>
        <SvgText x="0" y={CHART_HEIGHT - 24} fill="#71717A" fontSize="9">0</SvgText>
        {/* Grid lines */}
        <Line x1="24" y1={20} x2={CHART_WIDTH} y2={20} stroke="#27272A" strokeWidth="0.5" />
        <Line x1="24" y1={CHART_HEIGHT / 2} x2={CHART_WIDTH} y2={CHART_HEIGHT / 2} stroke="#27272A" strokeWidth="0.5" />
        <Line x1="24" y1={CHART_HEIGHT - 24} x2={CHART_WIDTH} y2={CHART_HEIGHT - 24} stroke="#27272A" strokeWidth="0.5" />
        {/* Data line */}
        {hasData && points && <Polyline points={points} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
        {/* Data points with value labels */}
        {hasData && displayData.map((d, i) => {
          const x = (i / Math.max(displayData.length - 1, 1)) * CHART_WIDTH;
          const y = CHART_HEIGHT - 24 - ((d.value / maxVal) * (CHART_HEIGHT - 44));
          return d.value > 0 ? (
            <SvgText key={`v${i}`} x={x} y={y - 8} fill={color} fontSize="9" textAnchor="middle" fontWeight="bold">{Math.round(d.value)}</SvgText>
          ) : null;
        })}
        {!hasData && <SvgText x={CHART_WIDTH / 2} y={CHART_HEIGHT / 2} fill="#71717A" fontSize="12" textAnchor="middle">Sem dados registrados</SvgText>}
      </Svg>
      <View style={chartStyles.dateRow}>
        {displayData.length > 0 ? (
          <>
            <Text style={chartStyles.dateText}>{displayData[0]?.date?.slice(5)}</Text>
            {displayData.length > 2 && <Text style={chartStyles.dateText}>{displayData[Math.floor(displayData.length / 2)]?.date?.slice(5)}</Text>}
            <Text style={chartStyles.dateText}>{displayData[displayData.length - 1]?.date?.slice(5)}</Text>
          </>
        ) : (
          <Text style={chartStyles.dateText}>Nenhum registro</Text>
        )}
      </View>
    </View>
  );
}

export default function ProgressScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const isPro = !!user?.is_pro;
  const [nutritionData, setNutritionData] = useState<any[]>([]);
  const [volumeData, setVolumeData] = useState<any[]>([]);
  const [runData, setRunData] = useState<any[]>([]);
  const [measurementData, setMeasurementData] = useState<any[]>([]);
  const [waterData, setWaterData] = useState<any[]>([]);
  const [period, setPeriod] = useState(7);
  const [refreshing, setRefreshing] = useState(false);

  const fetchProgress = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const headers = { 'Authorization': `Bearer ${token}` };
      const [nutRes, volRes, runRes, measRes, waterRes] = await Promise.all([
        fetch(`${BACKEND_URL}/api/progress/nutrition?days=${period}`, { headers }),
        fetch(`${BACKEND_URL}/api/progress/volume?days=${period}`, { headers }),
        fetch(`${BACKEND_URL}/api/progress/runs?days=${period}`, { headers }),
        fetch(`${BACKEND_URL}/api/measurements`, { headers }),
        fetch(`${BACKEND_URL}/api/water/history`, { headers }),
      ]);
      if (nutRes.ok) setNutritionData(await nutRes.json());
      if (volRes.ok) setVolumeData(await volRes.json());
      if (runRes.ok) setRunData(await runRes.json());
      if (measRes.ok) setMeasurementData(await measRes.json());
      if (waterRes.ok) setWaterData(await waterRes.json());
    } catch (e) { console.log(e); }
  };

  useEffect(() => { fetchProgress(); }, [period]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchProgress();
    setRefreshing(false);
  }, [period]);

  const calData: DataPoint[] = nutritionData.map(d => ({ date: d.date, value: d.calories }));
  const protData: DataPoint[] = nutritionData.map(d => ({ date: d.date, value: d.protein }));
  const volChartData: DataPoint[] = volumeData.map(d => ({ date: d.date, value: d.volume }));
  const distData: DataPoint[] = runData.map(d => ({ date: d.date, value: d.distance_km }));
  const paceData: DataPoint[] = runData.map(d => {
    const parts = (d.avg_pace || '0:00').split(':');
    return { date: d.date, value: parseInt(parts[0] || '0') + parseInt(parts[1] || '0') / 60 };
  });
  const weightData: DataPoint[] = measurementData.filter(d => d.weight).map(d => ({ date: d.date, value: d.weight }));
  const fatData: DataPoint[] = measurementData.filter(d => d.body_fat).map(d => ({ date: d.date, value: d.body_fat }));
  const muscleData: DataPoint[] = measurementData.filter(d => d.muscle_mass).map(d => ({ date: d.date, value: d.muscle_mass }));
  const waterChartData: DataPoint[] = waterData.map(d => ({ date: d.date, value: d.cups || 0 }));
  const bicepsData: DataPoint[] = measurementData.filter(d => d.biceps).map(d => ({ date: d.date, value: d.biceps }));
  const chestData: DataPoint[] = measurementData.filter(d => d.chest).map(d => ({ date: d.date, value: d.chest }));
  const waistData: DataPoint[] = measurementData.filter(d => d.waist).map(d => ({ date: d.date, value: d.waist }));
  const thighsData: DataPoint[] = measurementData.filter(d => d.thighs).map(d => ({ date: d.date, value: d.thighs }));
  const shouldersData: DataPoint[] = measurementData.filter(d => d.shoulders).map(d => ({ date: d.date, value: d.shoulders }));
  const calvesData: DataPoint[] = measurementData.filter(d => d.calves).map(d => ({ date: d.date, value: d.calves }));

  return (
    <SafeScreen title="Progresso" headerRight={
      <View style={styles.periodRow}>
        {[7, 30, 90, 365].map((d) => {
          const locked = !isPro && d > 7;
          return (
            <TouchableOpacity
              key={d}
              testID={`period-${d}-btn`}
              style={[styles.periodPill, period === d && styles.periodPillActive]}
              onPress={() => locked ? router.push('/paywall') : setPeriod(d)}
            >
              <Text style={[styles.periodText, period === d && styles.periodTextActive]}>
                {d === 365 ? '1A' : `${d}d`}
              </Text>
              {locked ? <Ionicons name="lock-closed" size={9} color="#71717A" style={{ marginLeft: 2 }} /> : null}
            </TouchableOpacity>
          );
        })}
      </View>
    }>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}>

        {/* Muscle Heatmap (always at top — most engaging visual) */}
        <MuscleHeatmap days={period} />

        {/* Body Measurements */}
        <View style={styles.chartCard}>
          <MiniChart data={weightData} label="Peso (kg)" color="#FFFFFF" />
        </View>
        <View style={styles.chartCard}>
          <MiniChart data={fatData} label="Gordura Corporal (%)" color="#A1A1AA" />
        </View>
        <View style={styles.chartCard}>
          <MiniChart data={muscleData} label="Massa Muscular (kg)" color="#FFFFFF" />
        </View>

        {/* Water Intake */}
        <View style={styles.chartCard}>
          <MiniChart data={waterChartData} label="Água (copos/dia)" color="#3B82F6" />
        </View>

        {/* Muscle Sizes */}
        <View style={styles.chartCard}>
          <MiniChart data={bicepsData} label="Bíceps (cm)" color="#FFFFFF" />
        </View>
        <View style={styles.chartCard}>
          <MiniChart data={chestData} label="Peito (cm)" color="#A1A1AA" />
        </View>
        <View style={styles.chartCard}>
          <MiniChart data={shouldersData} label="Ombros (cm)" color="#FFFFFF" />
        </View>
        <View style={styles.chartCard}>
          <MiniChart data={thighsData} label="Coxas (cm)" color="#A1A1AA" />
        </View>
        <View style={styles.chartCard}>
          <MiniChart data={calvesData} label="Panturrilha (cm)" color="#FFFFFF" />
        </View>
        <View style={styles.chartCard}>
          <MiniChart data={waistData} label="Cintura (cm)" color="#A1A1AA" />
        </View>

        {/* Calories Chart */}
        <View style={styles.chartCard}>
          <MiniChart data={calData} label="Calorias (kcal)" color="#FFFFFF" />
        </View>

        {/* Protein Chart */}
        <View style={styles.chartCard}>
          <MiniChart data={protData} label="Proteína (g)" color="#A1A1AA" />
        </View>

        {/* Volume Chart */}
        <View style={styles.chartCard}>
          <MiniChart data={volChartData} label="Volume de Treino (kg)" color="#FFFFFF" />
        </View>

        {/* Running Distance */}
        <View style={styles.chartCard}>
          <MiniChart data={distData} label="Corrida - Distância (km)" color="#A1A1AA" />
        </View>
        <View style={styles.chartCard}>
          <MiniChart data={paceData} label="Corrida - Pace (min/km)" color="#FFFFFF" />
        </View>
      </ScrollView>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  scroll: { flex: 1 },
  scrollContent: { padding: 24, paddingBottom: 100 },
  title: { fontSize: 28, fontWeight: '900', color: '#FFFFFF', letterSpacing: -0.5, marginBottom: 20 },
  periodRow: { flexDirection: 'row', gap: 8, marginBottom: 24 },
  periodPill: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A' },
  periodPillActive: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  periodText: { fontSize: 13, color: '#A1A1AA', fontWeight: '600' },
  periodTextActive: { color: '#000000', fontWeight: '700' },
  chartCard: { backgroundColor: '#0A0A0A', borderRadius: 16, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: '#27272A' },
});

const chartStyles = StyleSheet.create({
  container: { gap: 8 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  label: { fontSize: 13, color: '#71717A', fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  currentVal: { fontSize: 20, fontWeight: '800', color: '#FFFFFF' },
  dateRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  dateText: { fontSize: 10, color: '#71717A' },
  empty: { height: 80, justifyContent: 'center', alignItems: 'center' },
  emptyText: { fontSize: 12, color: '#71717A' },
});
