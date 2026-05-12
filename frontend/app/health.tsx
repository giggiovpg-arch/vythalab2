/**
 * Saúde — Biohacking Lab.
 *
 * Repositioned from a "metrics container" into an AI-driven bio-performance
 * intelligence panel. Sections (top → bottom):
 *
 *   1. Health Status Hero  ── readiness score + 4 vital chips (HRV, sleep,
 *                              stress, recovery) with pulsing glow ring.
 *   2. AI Health Insights  ── correlation cards generated from biosignals.
 *   3. Sleep Analytics     ── score + 7-day trend + interpretation.
 *   4. Nervous System      ── HRV interpretation + load tier.
 *   5. Cardiovascular      ── resting HR contextualized.
 *   6. Activity Compact    ── steps + active kcal + distance in one row.
 *   7. Wearable hub        ── compact connect card (moved to bottom).
 *
 * Backed by:
 *   - GET /api/health/today         (current biosignals)
 *   - GET /api/health/readiness     (personalized score + components)
 *   - GET /api/health/history?days  (sparkline series)
 */
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Platform,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Circle, Defs, LinearGradient as SvgGrad, Stop, Polyline } from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withRepeat,
  withSequence,
  Easing,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import SafeScreen from '../components/SafeScreen';
import HealthSync from '../lib/healthSync';
import { useHealthToday } from '../hooks/useHealthToday';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

// ─── Palette ────────────────────────────────────────────
const C = {
  bg0: '#000814',
  bg1: '#020617',
  surface: 'rgba(13,18,28,0.85)',
  surfaceBorder: 'rgba(0,229,255,0.08)',
  text: '#FFFFFF',
  textMuted: '#94A3B8',
  textDim: '#64748B',
  accent: '#00F5A0',
  accent2: '#00E5FF',
  warn: '#FBBF24',
  bad: '#F87171',
  purple: '#A78BFA',
};

// ─── Types ──────────────────────────────────────────────
type HistoryRow = {
  date: string;
  steps: number;
  active_kcal: number;
  distance_m: number;
  resting_hr: number | null;
  hrv_ms: number | null;
  sleep_total_min: number | null;
  sleep_score: number | null;
};

type ReadinessComp = { score: number; weight: number; note: string };
type Readiness = {
  score: number;
  tier: 'optimal' | 'moderate' | 'fatigue';
  components: { sleep: ReadinessComp; rhr: ReadinessComp; hrv: ReadinessComp; load: ReadinessComp };
  tdee_est: number | null;
  signals: {
    sleep_min: number | null;
    resting_hr: number | null;
    hrv_ms: number | null;
    kcal_burned_avg_7d: number;
  };
};

// ─── Tiny chart helpers ─────────────────────────────────
function Sparkline({
  data, color, width = 80, height = 22,
}: { data: (number | null)[]; color: string; width?: number; height?: number }) {
  const nums = data.map((v) => (typeof v === 'number' ? v : 0));
  if (nums.length < 2) return <View style={{ width, height }} />;
  const max = Math.max(...nums);
  const min = Math.min(...nums);
  const range = max - min || 1;
  const stepX = width / (nums.length - 1);
  const points = nums
    .map((v, i) => `${(i * stepX).toFixed(1)},${(height - ((v - min) / range) * height).toFixed(1)}`)
    .join(' ');
  return (
    <Svg width={width} height={height}>
      <Polyline points={points} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}

// ─── Animated readiness ring ────────────────────────────
function HealthRing({ pct, color }: { pct: number; color: string }) {
  const size = 176;
  const stroke = 11;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const dash = Math.max(0, Math.min(1, pct / 100)) * circ;
  const glow = useSharedValue(0.4);
  useEffect(() => {
    glow.value = withRepeat(
      withSequence(
        withTiming(0.85, { duration: 1700, easing: Easing.inOut(Easing.quad) }),
        withTiming(0.4, { duration: 1700, easing: Easing.inOut(Easing.quad) }),
      ),
      -1, true,
    );
  }, []);
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value }));

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={[
          { position: 'absolute', width: size + 36, height: size + 36, borderRadius: (size + 36) / 2, backgroundColor: color, opacity: 0.12 },
          glowStyle,
        ]}
      />
      <Svg width={size} height={size}>
        <Defs>
          <SvgGrad id="hrgrad" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={color} />
            <Stop offset="1" stopColor={C.accent2} />
          </SvgGrad>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.06)" strokeWidth={stroke} fill="transparent" />
        <Circle
          cx={size / 2} cy={size / 2} r={r} stroke="url(#hrgrad)"
          strokeWidth={stroke} fill="transparent" strokeLinecap="round"
          strokeDasharray={`${dash} ${circ}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
    </View>
  );
}

// ─── Helpers ────────────────────────────────────────────
const fmtHM = (min: number | null | undefined) => {
  if (!min || min <= 0) return '—';
  return `${Math.floor(min / 60)}h ${(min % 60).toString().padStart(2, '0')}m`;
};

const tierLabel = (t: string) =>
  t === 'optimal' ? 'OPTIMAL' : t === 'moderate' ? 'MODERATE' : 'FATIGUE';
const tierColor = (t: string) =>
  t === 'optimal' ? C.accent : t === 'moderate' ? C.warn : C.bad;
const tierMessage = (t: string) =>
  t === 'optimal' ? 'Sistema bem regulado — capacidade elevada hoje.'
  : t === 'moderate' ? 'Recuperação adequada — treino moderado recomendado.'
  : 'Sinais de fadiga — priorize recuperação e hidratação.';

const nervousSystemLabel = (hrv: number | null | undefined): { label: string; color: string; note: string } => {
  if (hrv == null || hrv <= 0)
    return { label: 'NÃO DISPONÍVEL', color: C.textDim, note: 'Conecte seu wearable para medir HRV.' };
  if (hrv >= 80) return { label: 'OPTIMAL', color: C.accent, note: 'Sistema nervoso bem regulado.' };
  if (hrv >= 50) return { label: 'BALANCED', color: C.accent2, note: 'Equilíbrio entre estresse e recuperação.' };
  if (hrv >= 30) return { label: 'ELEVATED', color: C.warn, note: 'Carga de estresse elevada.' };
  return { label: 'FATIGUED', color: C.bad, note: 'HRV baixa — recuperação prioritária.' };
};

const cardioContext = (rhr: number | null | undefined): string => {
  if (rhr == null) return 'Sem dado de FC. Sincronize seu wearable.';
  if (rhr < 55) return 'FC de repouso atlética — excelente recuperação cardiovascular.';
  if (rhr < 65) return 'FC de repouso saudável — recuperação cardiovascular estável.';
  if (rhr < 75) return 'FC de repouso normal — atenção à recuperação após cargas altas.';
  return 'FC de repouso elevada — sinal de overtraining ou estresse.';
};

// ─── Main screen ────────────────────────────────────────
export default function SaudeScreen() {
  const { data: today, refresh } = useHealthToday({ autoSync: true });
  const [hist, setHist] = useState<HistoryRow[]>([]);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [connected, setConnected] = useState<boolean | null>(null);

  const fetchAll = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      if (!token) return;
      const h = { Authorization: `Bearer ${token}` };
      const [hRes, rRes] = await Promise.all([
        fetch(`${BACKEND_URL}/api/health/history?days=7`, { headers: h }).catch(() => null),
        fetch(`${BACKEND_URL}/api/health/readiness`, { headers: h }).catch(() => null),
      ]);
      if (hRes && hRes.ok) setHist((await hRes.json()).rows || []);
      if (rRes && rRes.ok) setReadiness(await rRes.json());
    } catch (e) { console.log(e); }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);
  useEffect(() => {
    (async () => {
      try {
        if (!HealthSync.isSupported()) { setConnected(false); return; }
        const st = await HealthSync.getState();
        setConnected(!!st?.permissionsGranted);
      } catch { setConnected(false); }
    })();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refresh(), fetchAll()]);
    setRefreshing(false);
  }, [fetchAll, refresh]);

  const tColor = readiness ? tierColor(readiness.tier) : C.accent;
  const tLabel = readiness ? tierLabel(readiness.tier) : '—';

  // Series for sparklines (oldest → newest)
  const rhrSeries = hist.map((r) => r.resting_hr);
  const hrvSeries = hist.map((r) => r.hrv_ms);
  const sleepSeries = hist.map((r) => r.sleep_total_min ?? 0);
  const stepsSeries = hist.map((r) => r.steps || 0);

  const sleep_min = today.sleep_total_min ?? readiness?.signals.sleep_min ?? 0;
  const rhr = today.resting_hr ?? readiness?.signals.resting_hr ?? null;
  const hrv = today.hrv_ms ?? readiness?.signals.hrv_ms ?? null;
  const ns = nervousSystemLabel(hrv);

  // ─── AI correlation insights ──
  const insights = useMemo(() => {
    const out: { icon: any; color: string; text: string }[] = [];
    if (readiness) {
      const { components } = readiness;
      // Lowest-scoring axis = bottleneck
      const ranked = (Object.entries(components) as [string, ReadinessComp][])
        .sort((a, b) => a[1].score - b[1].score);
      const worst = ranked[0];
      const best = ranked[ranked.length - 1];
      if (worst[1].score < 70) {
        out.push({
          icon: 'alert-circle' as const,
          color: C.warn,
          text: `${worst[0].toUpperCase()}: ${worst[1].note}`,
        });
      }
      if (best[1].score >= 85) {
        out.push({
          icon: 'sparkles' as const,
          color: C.accent,
          text: `${best[0].toUpperCase()}: ${best[1].note}`,
        });
      }
    }
    // Sleep correlation
    if (sleep_min > 0 && rhr != null) {
      if (sleep_min < 360 && rhr > 70) {
        out.push({
          icon: 'pulse' as const, color: C.bad,
          text: 'Sono curto coincidiu com FC de repouso elevada — recuperação reduzida.',
        });
      } else if (sleep_min >= 480 && rhr < 65) {
        out.push({
          icon: 'trending-down' as const, color: C.accent,
          text: 'Sono longo + FC baixa indicam recuperação cardiovascular ótima.',
        });
      }
    }
    if (out.length === 0) {
      out.push({
        icon: 'analytics' as const, color: C.accent2,
        text: 'Sistema coletando dados — sincronize seu wearable para análises mais ricas.',
      });
    }
    return out;
  }, [readiness, sleep_min, rhr]);

  // Compact connect button when wearable not connected
  const onConnect = async () => {
    try {
      const status = await HealthSync.ensurePermissions();
      if (status === 'ok') {
        setConnected(true);
        await refresh();
        await fetchAll();
      } else if (status === 'unsupported') {
        Alert.alert('Indisponível', 'Sincronização via wearable disponível apenas no Android (Health Connect).');
      } else if (status === 'no_install') {
        Alert.alert('Health Connect', 'Instale o app Health Connect para sincronizar seu wearable.');
      } else {
        Alert.alert('Permissão negada', 'Conceda as permissões no Health Connect para sincronizar.');
      }
    } catch (e) { console.log(e); }
  };

  return (
    <SafeScreen>
      <LinearGradient colors={[C.bg0, C.bg1, '#000']} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <ScrollView
        contentContainerStyle={s.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}
      >
        {/* ─── HEADER ─── */}
        <View style={s.header}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Saúde</Text>
            <Text style={s.subtitle}>Performance Intelligence</Text>
          </View>
        </View>

        {/* ─── HEALTH STATUS HERO ─── */}
        <View style={[s.card, s.hero, { borderColor: `${tColor}40` }]}>
          <View style={s.heroTop}>
            <Text style={s.heroEyebrow}>HEALTH STATUS</Text>
            <View style={[s.heroPill, { borderColor: tColor }]}>
              <View style={[s.heroPillDot, { backgroundColor: tColor }]} />
              <Text style={[s.heroPillText, { color: tColor }]}>{tLabel}</Text>
            </View>
          </View>
          <View style={s.heroBody}>
            <HealthRing pct={readiness?.score ?? 0} color={tColor} />
            <View style={s.heroCenterOverlay}>
              <Text style={s.ringLbl}>READINESS</Text>
              <Text style={[s.ringVal, { color: tColor }]}>{readiness?.score ?? '—'}</Text>
              <Text style={s.ringTier}>{tLabel}</Text>
            </View>
          </View>
          <Text style={s.heroMsg}>{readiness ? tierMessage(readiness.tier) : 'Sincronizando dados…'}</Text>
          <View style={s.heroChipsRow}>
            <VitalChip label="HRV" value={hrv != null ? `${hrv}ms` : '—'} color={ns.color} />
            <VitalChip label="Sleep" value={fmtHM(sleep_min)} color={C.purple} />
            <VitalChip label="RHR" value={rhr != null ? `${rhr}bpm` : '—'} color="#FB923C" />
            <VitalChip label="TDEE" value={readiness?.tdee_est ? `${Math.round(readiness.tdee_est / 100) / 10}k` : '—'} color={C.accent2} />
          </View>
        </View>

        {/* ─── AI HEALTH INSIGHTS ─── */}
        <View style={[s.card]}>
          <View style={s.cardHeader}>
            <View style={s.cardHeaderLeft}>
              <View style={s.aiBadge}><Ionicons name="sparkles" size={11} color="#000" /></View>
              <Text style={s.cardTitle}>AI Health Insights</Text>
            </View>
          </View>
          <View style={{ gap: 10, marginTop: 12 }}>
            {insights.map((ins, i) => (
              <View key={i} style={s.insightRow}>
                <View style={[s.insightIcon, { backgroundColor: `${ins.color}1A`, borderColor: `${ins.color}40` }]}>
                  <Ionicons name={ins.icon} size={14} color={ins.color} />
                </View>
                <Text style={s.insightText} numberOfLines={3}>{ins.text}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* ─── SLEEP ANALYTICS ─── */}
        <View style={[s.card]}>
          <View style={s.cardHeader}>
            <Text style={s.cardTitle}>Sleep Analytics</Text>
            <Sparkline data={sleepSeries} color={C.purple} width={70} height={20} />
          </View>
          <View style={s.bigRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.bigValue}>{fmtHM(sleep_min)}</Text>
              <Text style={s.bigLabel}>última noite</Text>
            </View>
            {today.sleep_score != null && (
              <View style={s.scorePill}>
                <Text style={[s.scoreNum, { color: C.purple }]}>{Math.round(today.sleep_score)}</Text>
                <Text style={s.scoreLbl}>sleep score</Text>
              </View>
            )}
          </View>
          <View style={s.subStatsRow}>
            <SubStat label="Profundo" value={fmtHM(today.sleep_deep_min)} color={C.purple} />
            <SubStat label="REM" value={fmtHM(today.sleep_rem_min)} color={C.accent2} />
            <SubStat label="Acordado" value={fmtHM(today.sleep_awake_min)} color={C.warn} />
          </View>
          {readiness && (
            <View style={[s.interpretBox, { borderColor: `${C.purple}40`, backgroundColor: `${C.purple}10` }]}>
              <Ionicons name="moon" size={14} color={C.purple} />
              <Text style={s.interpretText}>{readiness.components.sleep.note}</Text>
            </View>
          )}
        </View>

        {/* ─── NERVOUS SYSTEM / HRV ─── */}
        <View style={[s.card]}>
          <View style={s.cardHeader}>
            <Text style={s.cardTitle}>Nervous System</Text>
            <Sparkline data={hrvSeries} color={ns.color} width={70} height={20} />
          </View>
          <View style={s.bigRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.bigValue}>{hrv != null ? `${hrv}` : '—'}<Text style={s.bigUnit}> ms</Text></Text>
              <Text style={s.bigLabel}>HRV (rMSSD)</Text>
            </View>
            <View style={[s.statePill, { borderColor: ns.color, backgroundColor: `${ns.color}12` }]}>
              <Text style={[s.stateText, { color: ns.color }]}>{ns.label}</Text>
            </View>
          </View>
          <View style={[s.interpretBox, { borderColor: `${ns.color}40`, backgroundColor: `${ns.color}10` }]}>
            <Ionicons name="pulse" size={14} color={ns.color} />
            <Text style={s.interpretText}>{ns.note}</Text>
          </View>
        </View>

        {/* ─── CARDIOVASCULAR ─── */}
        <View style={[s.card]}>
          <View style={s.cardHeader}>
            <Text style={s.cardTitle}>Cardiovascular</Text>
            <Sparkline data={rhrSeries} color="#FB923C" width={70} height={20} />
          </View>
          <View style={s.bigRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.bigValue}>{rhr != null ? rhr : '—'}<Text style={s.bigUnit}> bpm</Text></Text>
              <Text style={s.bigLabel}>FC de repouso</Text>
            </View>
            {today.avg_hr ? (
              <View style={s.scorePill}>
                <Text style={[s.scoreNum, { color: '#FB923C' }]}>{Math.round(today.avg_hr)}</Text>
                <Text style={s.scoreLbl}>FC média</Text>
              </View>
            ) : null}
          </View>
          <View style={[s.interpretBox, { borderColor: 'rgba(251,146,60,0.35)', backgroundColor: 'rgba(251,146,60,0.08)' }]}>
            <Ionicons name="heart" size={14} color="#FB923C" />
            <Text style={s.interpretText}>{cardioContext(rhr)}</Text>
          </View>
        </View>

        {/* ─── ACTIVITY (compact) ─── */}
        <View style={[s.card]}>
          <View style={s.cardHeader}>
            <Text style={s.cardTitle}>Atividade</Text>
            <Sparkline data={stepsSeries} color={C.accent} width={70} height={20} />
          </View>
          <View style={s.actRow}>
            <ActStat label="Passos" value={today.steps ? today.steps.toLocaleString('pt-BR') : '—'} color={C.accent} />
            <ActStat label="Kcal ativ." value={today.active_kcal > 0 ? Math.round(today.active_kcal).toString() : '—'} color={C.warn} />
            <ActStat
              label="Distância"
              value={today.distance_m > 0 ? `${(today.distance_m / 1000).toFixed(1)}km` : '—'}
              color={C.accent2}
            />
          </View>
        </View>

        {/* ─── WEARABLE (compact, bottom) ─── */}
        {connected === false && (
          <TouchableOpacity activeOpacity={0.85} onPress={onConnect} style={[s.card, s.connectCard]}>
            <View style={s.connectIconBox}>
              <Ionicons name="watch-outline" size={20} color={C.accent2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.connectTitle}>Conectar seu wearable</Text>
              <Text style={s.connectSubtitle}>
                Desbloqueia análise de HRV, sono profundo e recuperação.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={C.textMuted} />
          </TouchableOpacity>
        )}

        <View style={{ height: 24 }} />
      </ScrollView>
    </SafeScreen>
  );
}

// ─── Sub-widgets ────────────────────────────────────────
function VitalChip({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={[s.vChip, { borderColor: `${color}40`, backgroundColor: `${color}0F` }]}>
      <Text style={[s.vChipVal, { color }]}>{value}</Text>
      <Text style={s.vChipLbl}>{label}</Text>
    </View>
  );
}
function SubStat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={s.subStat}>
      <View style={[s.subStatDot, { backgroundColor: color }]} />
      <View style={{ flex: 1 }}>
        <Text style={s.subStatVal}>{value}</Text>
        <Text style={s.subStatLbl}>{label}</Text>
      </View>
    </View>
  );
}
function ActStat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={s.actStat}>
      <Text style={[s.actVal, { color }]}>{value}</Text>
      <Text style={s.actLbl}>{label}</Text>
    </View>
  );
}

// ─── Styles ─────────────────────────────────────────────
const s = StyleSheet.create({
  scroll: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 },
  header: { marginBottom: 12 },
  title: { color: C.text, fontSize: 22, fontWeight: '800', letterSpacing: -0.4 },
  subtitle: { color: C.textMuted, fontSize: 12, fontWeight: '600', marginTop: 2, letterSpacing: 0.3 },

  card: {
    backgroundColor: C.surface,
    borderRadius: 22,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: C.surfaceBorder,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { color: C.text, fontSize: 15, fontWeight: '800', letterSpacing: -0.2 },
  aiBadge: { width: 18, height: 18, borderRadius: 6, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },

  // ── Hero ──
  hero: { paddingBottom: 18 },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroEyebrow: { color: C.textDim, fontSize: 10, fontWeight: '900', letterSpacing: 2.5 },
  heroPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999,
    borderWidth: 1, backgroundColor: 'rgba(0,0,0,0.3)',
  },
  heroPillDot: { width: 6, height: 6, borderRadius: 3 },
  heroPillText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  heroBody: { alignItems: 'center', paddingVertical: 12, position: 'relative' },
  heroCenterOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  ringLbl: { color: C.textDim, fontSize: 9, fontWeight: '900', letterSpacing: 3, marginBottom: 4 },
  ringVal: { fontSize: 52, fontWeight: '900', letterSpacing: -2, lineHeight: 56 },
  ringTier: { color: C.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginTop: 2 },
  heroMsg: {
    color: C.text, fontSize: 13, fontWeight: '500', textAlign: 'center',
    marginTop: 4, paddingHorizontal: 12, lineHeight: 18,
  },
  heroChipsRow: { flexDirection: 'row', gap: 8, marginTop: 16 },
  vChip: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 14, borderWidth: 1 },
  vChipVal: { fontSize: 14, fontWeight: '900' },
  vChipLbl: { color: C.textMuted, fontSize: 9, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', marginTop: 2 },

  // ── Insights ──
  insightRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.02)',
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.05)',
  },
  insightIcon: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  insightText: { flex: 1, color: '#E2E8F0', fontSize: 12.5, fontWeight: '500', lineHeight: 17 },

  // ── Big rows / numbers ──
  bigRow: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 12, gap: 12 },
  bigValue: { color: C.text, fontSize: 32, fontWeight: '900', letterSpacing: -1.2 },
  bigUnit: { color: C.textMuted, fontSize: 14, fontWeight: '600' },
  bigLabel: { color: C.textMuted, fontSize: 11, fontWeight: '600', marginTop: 2 },
  scorePill: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
  },
  scoreNum: { fontSize: 18, fontWeight: '900' },
  scoreLbl: { color: C.textMuted, fontSize: 9, fontWeight: '700', letterSpacing: 0.4 },
  statePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  stateText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },

  subStatsRow: { flexDirection: 'row', gap: 12, marginTop: 14 },
  subStat: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(255,255,255,0.02)', borderRadius: 12, padding: 10,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)',
  },
  subStatDot: { width: 8, height: 8, borderRadius: 4 },
  subStatVal: { color: C.text, fontSize: 12, fontWeight: '800' },
  subStatLbl: { color: C.textMuted, fontSize: 9, fontWeight: '600', marginTop: 1, letterSpacing: 0.3 },

  interpretBox: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderRadius: 12, padding: 10, borderWidth: 1, marginTop: 12,
  },
  interpretText: { flex: 1, color: '#E2E8F0', fontSize: 12, fontWeight: '500', lineHeight: 17 },

  // ── Activity ──
  actRow: { flexDirection: 'row', gap: 12, marginTop: 14 },
  actStat: {
    flex: 1, alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.02)', borderRadius: 14, padding: 12,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)',
  },
  actVal: { fontSize: 18, fontWeight: '900' },
  actLbl: { color: C.textMuted, fontSize: 10, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 4 },

  // ── Wearable connect ──
  connectCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  connectIconBox: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: 'rgba(0,229,255,0.10)',
    borderWidth: 1, borderColor: 'rgba(0,229,255,0.25)',
    alignItems: 'center', justifyContent: 'center',
  },
  connectTitle: { color: C.text, fontSize: 14, fontWeight: '800' },
  connectSubtitle: { color: C.textMuted, fontSize: 11, fontWeight: '500', marginTop: 2, lineHeight: 16 },
});
