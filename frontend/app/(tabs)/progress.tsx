import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Dimensions } from 'react-native';
import SafeScreen from '../../components/SafeScreen';
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';

import Svg, { Polyline, Polygon, Circle, Text as SvgText, Line, Defs, LinearGradient, Stop } from 'react-native-svg';
import MuscleHeatmap from '../../components/MuscleHeatmap';
import DualAxisChart from '../../components/DualAxisChart';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;
const SCREEN_W = Dimensions.get('window').width;
const CHART_WIDTH = SCREEN_W - 80; // card padding 16 each side + 24 left for axis
const CHART_HEIGHT = 160;
const CHART_PAD_TOP = 24;
const CHART_PAD_BOTTOM = 28;
const CHART_PAD_LEFT = 28;
const CHART_PLOT_W = CHART_WIDTH - CHART_PAD_LEFT;

interface DataPoint {
  date: string;
  value: number;
}

// Format value with appropriate decimal precision (avoid trailing zeros)
function fmt(n: number, dec = 1): string {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 100) return n.toFixed(0);
  if (Math.abs(n) >= 10) return (Math.round(n * 10) / 10).toString();
  return (Math.round(n * 100) / 100).toString();
}

function MiniChart({ data, color = '#FFFFFF', label, unit = '' }: { data: DataPoint[], color?: string, label: string, unit?: string }) {
  const validData = (data || []).filter((d) => Number.isFinite(d.value) && d.value > 0);
  const hasData = validData.length > 0;
  // Smart Y-domain: padding above max & below min (or 0)
  const values = validData.map((d) => d.value);
  const dataMax = hasData ? Math.max(...values) : 100;
  const dataMin = hasData ? Math.min(...values) : 0;
  const range = Math.max(dataMax - dataMin, dataMax * 0.05, 1);
  const yMax = dataMax + range * 0.15;
  const yMin = Math.max(0, dataMin - range * 0.15);
  const yRange = yMax - yMin || 1;

  const plotH = CHART_HEIGHT - CHART_PAD_TOP - CHART_PAD_BOTTOM;

  const xFor = (i: number, total: number) => {
    if (total <= 1) return CHART_PAD_LEFT + CHART_PLOT_W / 2;
    return CHART_PAD_LEFT + (i / (total - 1)) * CHART_PLOT_W;
  };
  const yFor = (v: number) => CHART_PAD_TOP + plotH - ((v - yMin) / yRange) * plotH;

  const points = hasData
    ? validData.map((d, i) => `${xFor(i, validData.length)},${yFor(d.value)}`).join(' ')
    : '';
  const areaPoints = hasData
    ? `${CHART_PAD_LEFT},${CHART_PAD_TOP + plotH} ${points} ${xFor(validData.length - 1, validData.length)},${CHART_PAD_TOP + plotH}`
    : '';

  // Compute trend (% change)
  const first = validData[0]?.value || 0;
  const last = validData[validData.length - 1]?.value || 0;
  const trendPct = first > 0 ? ((last - first) / first) * 100 : 0;
  const trendUp = trendPct > 0.5;
  const trendDown = trendPct < -0.5;

  const gradId = `g_${label.replace(/\W/g, '')}`;

  return (
    <View style={chartStyles.container}>
      <View style={chartStyles.header}>
        <View style={{ flex: 1 }}>
          <Text style={chartStyles.label}>{label}</Text>
          {hasData && (
            <View style={chartStyles.metaRow}>
              <Text style={chartStyles.minMax}>min {fmt(dataMin)} · max {fmt(dataMax)}</Text>
              {validData.length > 1 && (
                <View style={[
                  chartStyles.trendPill,
                  trendUp && chartStyles.trendUp,
                  trendDown && chartStyles.trendDown,
                ]}>
                  <Ionicons
                    name={trendUp ? 'arrow-up' : trendDown ? 'arrow-down' : 'remove'}
                    size={9}
                    color={trendUp ? '#10B981' : trendDown ? '#EF4444' : '#A1A1AA'}
                  />
                  <Text style={[
                    chartStyles.trendText,
                    trendUp && { color: '#10B981' },
                    trendDown && { color: '#EF4444' },
                  ]}>{Math.abs(trendPct).toFixed(1)}%</Text>
                </View>
              )}
            </View>
          )}
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[chartStyles.currentVal, { color }]}>{hasData ? fmt(last) : '—'}</Text>
          {!!unit && hasData && <Text style={chartStyles.unit}>{unit}</Text>}
        </View>
      </View>

      <Svg width={CHART_WIDTH} height={CHART_HEIGHT}>
        <Defs>
          <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity="0.45" />
            <Stop offset="0.6" stopColor={color} stopOpacity="0.12" />
            <Stop offset="1" stopColor={color} stopOpacity="0" />
          </LinearGradient>
        </Defs>

        {/* Y-axis labels */}
        <SvgText x="0" y={CHART_PAD_TOP + 4} fill="#52525B" fontSize="9" fontWeight="600">{fmt(yMax)}</SvgText>
        <SvgText x="0" y={CHART_PAD_TOP + plotH / 2 + 3} fill="#52525B" fontSize="9" fontWeight="600">{fmt((yMax + yMin) / 2)}</SvgText>
        <SvgText x="0" y={CHART_PAD_TOP + plotH + 3} fill="#52525B" fontSize="9" fontWeight="600">{fmt(yMin)}</SvgText>

        {/* Grid lines */}
        <Line x1={CHART_PAD_LEFT} y1={CHART_PAD_TOP} x2={CHART_WIDTH} y2={CHART_PAD_TOP} stroke="#1F1F22" strokeWidth="1" strokeDasharray="2 4" />
        <Line x1={CHART_PAD_LEFT} y1={CHART_PAD_TOP + plotH / 2} x2={CHART_WIDTH} y2={CHART_PAD_TOP + plotH / 2} stroke="#1F1F22" strokeWidth="1" strokeDasharray="2 4" />
        <Line x1={CHART_PAD_LEFT} y1={CHART_PAD_TOP + plotH} x2={CHART_WIDTH} y2={CHART_PAD_TOP + plotH} stroke="#27272A" strokeWidth="1" />

        {/* Area fill under line */}
        {hasData && validData.length > 1 && (
          <Polygon points={areaPoints} fill={`url(#${gradId})`} />
        )}

        {/* Line */}
        {hasData && validData.length > 1 && (
          <Polyline points={points} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        )}

        {/* Data points */}
        {hasData && validData.map((d, i) => {
          const cx = xFor(i, validData.length);
          const cy = yFor(d.value);
          const isLast = i === validData.length - 1;
          return (
            <Circle
              key={`p${i}`}
              cx={cx}
              cy={cy}
              r={isLast ? 4 : 2.5}
              fill={isLast ? color : '#000'}
              stroke={color}
              strokeWidth={isLast ? 2 : 1.5}
            />
          );
        })}

        {/* Last value tooltip */}
        {hasData && validData.length > 0 && (() => {
          const i = validData.length - 1;
          const cx = xFor(i, validData.length);
          const cy = yFor(validData[i].value);
          const valStr = fmt(validData[i].value);
          const tipW = Math.max(34, valStr.length * 7);
          const tipX = Math.min(Math.max(cx - tipW / 2, 4), CHART_WIDTH - tipW - 4);
          const tipY = Math.max(cy - 22, CHART_PAD_TOP - 4);
          return (
            <SvgText
              key="tip"
              x={tipX + tipW / 2}
              y={tipY + 12}
              fill={color}
              fontSize="11"
              fontWeight="900"
              textAnchor="middle"
            >{valStr}</SvgText>
          );
        })()}

        {!hasData && <SvgText x={CHART_WIDTH / 2} y={CHART_HEIGHT / 2} fill="#52525B" fontSize="11" textAnchor="middle">Sem dados registrados</SvgText>}
      </Svg>

      <View style={chartStyles.dateRow}>
        {validData.length > 0 ? (
          <>
            <Text style={chartStyles.dateText}>{validData[0]?.date?.slice(5)}</Text>
            {validData.length > 2 && <Text style={chartStyles.dateText}>{validData[Math.floor(validData.length / 2)]?.date?.slice(5)}</Text>}
            <Text style={chartStyles.dateText}>{validData[validData.length - 1]?.date?.slice(5)}</Text>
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
  const { theme } = useTheme();
  const cardTheme = { backgroundColor: theme.bgCard, borderColor: theme.borderColor };
  const isPro = !!user?.is_pro;
  const [nutritionData, setNutritionData] = useState<any[]>([]);
  const [volumeData, setVolumeData] = useState<any[]>([]);
  const [runData, setRunData] = useState<any[]>([]);
  const [measurementData, setMeasurementData] = useState<any[]>([]);
  const [waterData, setWaterData] = useState<any[]>([]);
  const [period, setPeriod] = useState(7);
  const [refreshing, setRefreshing] = useState(false);

  // Selectable series for the merged Body Composition chart
  const [compVisible, setCompVisible] = useState<{ weight: boolean; muscle: boolean; fat: boolean }>({
    weight: true, muscle: true, fat: true,
  });
  const toggleSeries = (k: 'weight' | 'muscle' | 'fat') =>
    setCompVisible((p) => ({ ...p, [k]: !p[k] }));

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
    return { date: d.date, value: parseFloat(parts[0] || '0') + parseFloat(parts[1] || '0') / 60 };
  });
  const weightData: DataPoint[] = measurementData.filter(d => d.weight).map(d => ({ date: d.date, value: d.weight }));
  const fatData: DataPoint[] = measurementData.filter(d => d.body_fat).map(d => ({ date: d.date, value: d.body_fat }));
  const muscleData: DataPoint[] = measurementData.filter(d => d.muscle_mass).map(d => ({ date: d.date, value: d.muscle_mass }));
  const waterChartData: DataPoint[] = waterData.map(d => ({ date: d.date, value: d.cups || 0 }));

  // Body composition aligned (Weight/BF/MM use same date axis from measurementData)
  const compDates = measurementData.map(d => d.date);
  const compWeight = measurementData.map(d => d.weight ?? NaN);
  const compFat = measurementData.map(d => d.body_fat ?? NaN);
  const compMuscle = measurementData.map(d => d.muscle_mass ?? NaN);

  // Running data aligned (Distance + Pace on same date axis)
  const runDates = runData.map(d => d.date);
  const runDist = runData.map(d => d.distance_km ?? NaN);
  const runPace = runData.map(d => {
    const parts = (d.avg_pace || '').split(':');
    if (parts.length !== 2) return NaN;
    return parseFloat(parts[0]) + parseFloat(parts[1]) / 60;
  });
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
              style={[styles.periodPill, period === d && [styles.periodPillActive, { backgroundColor: theme.accent, borderColor: theme.accent }]]}
              onPress={() => locked ? router.push('/paywall') : setPeriod(d)}
            >
              <Text style={[styles.periodText, period === d && [styles.periodTextActive, { color: '#000' }]]}>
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

        {/* ANALYTICS TOOLS (entry points moved from Perfil) */}
        <View style={styles.toolsCard}>
          <View style={styles.toolsTitleRow}>
            <Ionicons name="analytics" size={13} color="#A78BFA" />
            <Text style={styles.toolsTitle}>Analytics & Body Tools</Text>
          </View>
          <View style={styles.toolsGrid}>
            <TouchableOpacity
              style={styles.toolBtn}
              activeOpacity={0.8}
              onPress={() => router.push('/weekly-insights')}
              testID="prog-tool-plateau"
            >
              <View style={[styles.toolIcon, { backgroundColor: 'rgba(251,191,36,0.18)', borderColor: 'rgba(251,191,36,0.40)' }]}>
                <Ionicons name="alert-circle" size={16} color="#FBBF24" />
              </View>
              <Text style={styles.toolLbl}>Platô AI</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.toolBtn}
              activeOpacity={0.8}
              onPress={() => router.push('/records')}
              testID="prog-tool-records"
            >
              <View style={[styles.toolIcon, { backgroundColor: 'rgba(0,229,255,0.18)', borderColor: 'rgba(0,229,255,0.40)' }]}>
                <Ionicons name="trophy" size={16} color="#00E5FF" />
              </View>
              <Text style={styles.toolLbl}>Recordes</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.toolBtn}
              activeOpacity={0.8}
              onPress={() => router.push('/exercise-history')}
              testID="prog-tool-history"
            >
              <View style={[styles.toolIcon, { backgroundColor: 'rgba(0,245,176,0.18)', borderColor: 'rgba(0,245,176,0.40)' }]}>
                <Ionicons name="time" size={16} color="#00F5B0" />
              </View>
              <Text style={styles.toolLbl}>Histórico</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.toolBtn}
              activeOpacity={0.8}
              onPress={() => router.push('/weekly-summary')}
              testID="prog-tool-summary"
            >
              <View style={[styles.toolIcon, { backgroundColor: 'rgba(167,139,250,0.18)', borderColor: 'rgba(167,139,250,0.40)' }]}>
                <Ionicons name="document-text" size={16} color="#A78BFA" />
              </View>
              <Text style={styles.toolLbl}>Resumo</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Body Composition — combined chart with selectable series.
            Bars = Peso/Massa Muscular (kg) on LEFT axis.
            Line = % Gordura on RIGHT axis. */}
        <View style={[styles.chartCard, cardTheme, { padding: 0 }]}>
          <View style={styles.compHeader}>
            <Text style={styles.compTitle}>Composição Corporal</Text>
            <Text style={styles.compSubtitle}>Selecione os dados a exibir</Text>
            <View style={styles.compChipRow}>
              <TouchableOpacity
                onPress={() => toggleSeries('weight')}
                style={[styles.compChip, compVisible.weight && { borderColor: theme.accent, backgroundColor: `${theme.accent}20` }]}
                testID="comp-toggle-weight"
              >
                <View style={[styles.compDot, { backgroundColor: theme.accent }]} />
                <Text style={[styles.compChipText, compVisible.weight && { color: '#FFF' }]}>Peso</Text>
                {compVisible.weight && <Ionicons name="checkmark" size={12} color={theme.accent} />}
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => toggleSeries('muscle')}
                style={[styles.compChip, compVisible.muscle && { borderColor: '#A78BFA', backgroundColor: 'rgba(167,139,250,0.18)' }]}
                testID="comp-toggle-muscle"
              >
                <View style={[styles.compDot, { backgroundColor: '#A78BFA' }]} />
                <Text style={[styles.compChipText, compVisible.muscle && { color: '#FFF' }]}>Massa Muscular</Text>
                {compVisible.muscle && <Ionicons name="checkmark" size={12} color="#A78BFA" />}
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => toggleSeries('fat')}
                style={[styles.compChip, compVisible.fat && { borderColor: '#F97316', backgroundColor: 'rgba(249,115,22,0.18)' }]}
                testID="comp-toggle-fat"
              >
                <View style={[styles.compDot, { backgroundColor: '#F97316' }]} />
                <Text style={[styles.compChipText, compVisible.fat && { color: '#FFF' }]}>% Gordura</Text>
                {compVisible.fat && <Ionicons name="checkmark" size={12} color="#F97316" />}
              </TouchableOpacity>
            </View>
          </View>
          {(() => {
            const series: any[] = [];
            if (compVisible.weight) {
              series.push({ label: 'Peso',           color: theme.accent, unit: 'kg', type: 'bar',  values: compWeight });
            }
            if (compVisible.muscle) {
              series.push({ label: 'Massa Muscular', color: '#A78BFA',    unit: 'kg', type: 'bar',  values: compMuscle });
            }
            if (compVisible.fat) {
              series.push({ label: '% Gordura',      color: '#F97316',    unit: '%',  type: 'line', rightAxis: true, values: compFat });
            }
            if (compDates.length === 0) {
              return (
                <View style={styles.compEmpty}>
                  <Ionicons name="bar-chart-outline" size={24} color="#52525B" />
                  <Text style={styles.compEmptyText}>Registre suas medidas para ver o gráfico</Text>
                  <TouchableOpacity
                    style={styles.compEmptyBtn}
                    onPress={() => router.push('/medidas')}
                    testID="comp-empty-cta"
                  >
                    <Text style={styles.compEmptyBtnText}>Registrar Medidas</Text>
                  </TouchableOpacity>
                </View>
              );
            }
            if (series.length === 0) {
              return (
                <View style={styles.compEmpty}>
                  <Ionicons name="eye-off-outline" size={20} color="#52525B" />
                  <Text style={styles.compEmptyText}>Selecione ao menos uma série acima</Text>
                </View>
              );
            }
            return (
              <DualAxisChart
                title=""
                dates={compDates}
                series={series}
              />
            );
          })()}
        </View>

        {/* Water Intake */}
        <View style={[styles.chartCard, cardTheme]}>
          <MiniChart data={waterChartData} label="Água" unit="copos/dia" color="#3B82F6" />
        </View>

        {/* Muscle Sizes */}
        <View style={[styles.chartCard, cardTheme]}>
          <MiniChart data={bicepsData} label="Bíceps" unit="cm" color="#FFFFFF" />
        </View>
        <View style={[styles.chartCard, cardTheme]}>
          <MiniChart data={chestData} label="Peito" unit="cm" color="#A1A1AA" />
        </View>
        <View style={[styles.chartCard, cardTheme]}>
          <MiniChart data={shouldersData} label="Ombros" unit="cm" color="#FFFFFF" />
        </View>
        <View style={[styles.chartCard, cardTheme]}>
          <MiniChart data={thighsData} label="Coxas" unit="cm" color="#A1A1AA" />
        </View>
        <View style={[styles.chartCard, cardTheme]}>
          <MiniChart data={calvesData} label="Panturrilha" unit="cm" color="#FFFFFF" />
        </View>
        <View style={[styles.chartCard, cardTheme]}>
          <MiniChart data={waistData} label="Cintura" unit="cm" color="#A1A1AA" />
        </View>

        {/* Calories Chart */}
        <View style={[styles.chartCard, cardTheme]}>
          <MiniChart data={calData} label="Calorias" unit="kcal" color="#FFFFFF" />
        </View>

        {/* Protein Chart */}
        <View style={[styles.chartCard, cardTheme]}>
          <MiniChart data={protData} label="Proteína" unit="g" color="#A1A1AA" />
        </View>

        {/* Volume Chart */}
        <View style={[styles.chartCard, cardTheme]}>
          <MiniChart data={volChartData} label="Volume de Treino" unit="kg" color={theme.accent} />
        </View>

        {/* Running — combined Distance (bar) + Pace (line right axis) */}
        <DualAxisChart
          title="Corrida · Distância & Pace"
          dates={runDates}
          series={[
            { label: 'Distância', color: '#3B82F6', unit: 'km', type: 'bar', values: runDist },
            { label: 'Pace', color: '#22C55E', unit: 'min/km', type: 'line', rightAxis: true, values: runPace },
          ]}
        />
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
  chartCard: { backgroundColor: '#0A0A0A', borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: '#1F1F22' },

  // TOOLS card (entry points moved from Perfil)
  toolsCard: {
    padding: 14, marginBottom: 16,
    backgroundColor: 'rgba(11,11,11,0.85)',
    borderWidth: 1, borderColor: 'rgba(167,139,250,0.18)',
    borderRadius: 18,
  },
  toolsTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  toolsTitle: { color: '#FFF', fontSize: 11, fontWeight: '800', letterSpacing: 1.3 },
  toolsGrid: { flexDirection: 'row', gap: 8 },
  toolBtn: {
    flex: 1, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)',
  },
  toolIcon: {
    width: 32, height: 32, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, marginBottom: 6,
  },
  toolLbl: { color: '#FFF', fontSize: 10, fontWeight: '700', letterSpacing: 0.2 },

  // COMPOSITION CARD (selectable series)
  compHeader: { padding: 16, paddingBottom: 8 },
  compTitle: { color: '#FFF', fontSize: 15, fontWeight: '900', letterSpacing: -0.3 },
  compSubtitle: { color: '#71717A', fontSize: 11, fontWeight: '600', marginTop: 2, marginBottom: 12 },
  compChipRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  compChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  compDot: { width: 7, height: 7, borderRadius: 4 },
  compChipText: { color: '#A1A1AA', fontSize: 10, fontWeight: '800' },
  compEmpty: { alignItems: 'center', paddingVertical: 30, paddingHorizontal: 20 },
  compEmptyText: { color: '#71717A', fontSize: 12, marginTop: 8, textAlign: 'center' },
  compEmptyBtn: {
    marginTop: 12, paddingHorizontal: 16, paddingVertical: 10,
    borderRadius: 999, backgroundColor: 'rgba(0,229,255,0.10)',
    borderWidth: 1, borderColor: 'rgba(0,229,255,0.30)',
  },
  compEmptyBtnText: { color: '#00E5FF', fontSize: 11, fontWeight: '800' },
});

const chartStyles = StyleSheet.create({
  container: { gap: 6 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 },
  label: { fontSize: 11, color: '#A1A1AA', fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  minMax: { fontSize: 10, color: '#52525B', fontWeight: '600' },
  trendPill: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 8, backgroundColor: '#1F1F22' },
  trendUp: { backgroundColor: 'rgba(16,185,129,0.12)' },
  trendDown: { backgroundColor: 'rgba(239,68,68,0.12)' },
  trendText: { fontSize: 9, color: '#A1A1AA', fontWeight: '800' },
  currentVal: { fontSize: 26, fontWeight: '900', color: '#FFFFFF', letterSpacing: -0.5, lineHeight: 30 },
  unit: { fontSize: 10, color: '#71717A', fontWeight: '700', marginTop: -2 },
  dateRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2, paddingHorizontal: 4 },
  dateText: { fontSize: 10, color: '#52525B', fontWeight: '600' },
  empty: { height: 80, justifyContent: 'center', alignItems: 'center' },
  emptyText: { fontSize: 12, color: '#71717A' },
});
