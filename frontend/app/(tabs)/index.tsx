/**
 * VythaLab — Dashboard
 *
 * Premium AI-powered "human performance operating system" layout.
 *
 * Visual hierarchy (top → bottom):
 *  1. Header  ............... brand + adaptive greeting + bell + streak chip
 *  2. ReadinessHeroCard ..... animated radial ring + AI recommendation
 *  3. Inline metrics row .... Sleep / HR / Steps / Recovery delta
 *  4. AI Insights feed ...... contextual chips driven by recovery/plateau/nutrition
 *  5. Today's Plan .......... selected-day workout / running / rest
 *  6. Nutrition ............. calorie ring + animated macro bars
 *  7. Recovery summary ...... 3 buckets (recovered / recovering / fatigued)
 *  8. Weekly trends ......... sparklines for consistency, calories, sleep, score
 *
 * Aesthetic: black + navy gradient background, cyan/teal accents, soft
 * glassmorphism, subtle glow. Inspired by Whoop / Tesla UI / biohacking apps.
 */
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
} from 'react-native';
import SafeScreen from '../../components/SafeScreen';
import { DashboardSkeleton } from '../../components/Skeleton';
import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '../../context/AuthContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, {
  Circle,
  Defs,
  LinearGradient as SvgLinearGradient,
  Stop,
  Path,
  Polyline,
} from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withRepeat,
  withSequence,
  Easing,
} from 'react-native-reanimated';
import { useHealthToday } from '../../hooks/useHealthToday';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

// ─── Palette ────────────────────────────────────────────
const COLORS = {
  bg0: '#000814',
  bg1: '#020617',
  bg2: '#0A0F18',
  surface: 'rgba(13,18,28,0.85)',
  surfaceBorder: 'rgba(0,229,255,0.08)',
  text: '#FFFFFF',
  textMuted: '#94A3B8',
  textDim: '#64748B',
  accent: '#00F5A0',
  accent2: '#00E5FF',
  warn: '#FBBF24',
  bad: '#F87171',
};

// ─── Types ──────────────────────────────────────────────
interface DashboardData {
  workouts_this_week: number;
  total_volume_week: number;
  total_duration_week_min?: number;
  adherence_week_pct?: number;
  weekly_calories_burned?: number;
  today_calories: number;
  today_protein: number;
  today_carbs?: number;
  today_fat?: number;
  streak: number;
  level: number;
  xp: number;
  nutrition_goals: { calories: number; protein: number; carbs: number; fat: number };
  recovery_pct?: number;
}

type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
const DAY_KEYS: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_SHORT: Record<DayKey, string> = {
  mon: 'Seg', tue: 'Ter', wed: 'Qua', thu: 'Qui', fri: 'Sex', sat: 'Sáb', sun: 'Dom',
};
const dateToKey = (d: Date): DayKey =>
  (['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as DayKey[])[d.getDay()];

interface ScheduleItem {
  type: 'workout' | 'running' | 'rest';
  workout_id?: string;
  workout_name?: string;
}

interface MuscleRec { name: string; status: string; ready_in_hours?: number }

// ─── Helpers ────────────────────────────────────────────
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

const readinessTier = (pct: number): {
  label: string; color: string; recommendation: string;
} => {
  if (pct >= 75)
    return {
      label: 'Optimal',
      color: COLORS.accent,
      recommendation: 'Pronto para sessão de alta intensidade hoje.',
    };
  if (pct >= 50)
    return {
      label: 'Moderate',
      color: COLORS.warn,
      recommendation: 'Treino moderado recomendado — priorize técnica.',
    };
  return {
    label: 'Fatigue',
    color: COLORS.bad,
    recommendation: 'Foco em recuperação ativa e mobilidade.',
  };
};

const adaptiveGreeting = (recovery: number, sleepMin: number, hr: number | null): string => {
  if (recovery >= 80) return 'Sua capacidade de treino está elevada hoje.';
  if (sleepMin > 0 && sleepMin < 360) return 'Sono baixo — priorize hidratação e leveza.';
  if (recovery >= 65) return 'Recuperação ótima detectada.';
  if (hr != null && hr > 75) return 'FC de repouso elevada — escute seu corpo.';
  if (recovery < 50) return 'Sinal de fadiga — recuperação ativa hoje.';
  return 'Foco hoje, evolução sempre.';
};

// ─── Animated radial readiness ring ─────────────────────
function ReadinessRing({ pct, color }: { pct: number; color: string }) {
  const size = 196;
  const stroke = 12;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const dash = (clamp01(pct / 100)) * circ;

  // Subtle pulsing glow
  const glow = useSharedValue(0.5);
  useEffect(() => {
    glow.value = withRepeat(
      withSequence(
        withTiming(0.9, { duration: 1500, easing: Easing.inOut(Easing.quad) }),
        withTiming(0.5, { duration: 1500, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );
  }, []);
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value }));

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={[
          {
            position: 'absolute',
            width: size + 40,
            height: size + 40,
            borderRadius: (size + 40) / 2,
            backgroundColor: color,
          },
          glowStyle,
          { opacity: 0.12 },
        ]}
      />
      <Svg width={size} height={size}>
        <Defs>
          <SvgLinearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity="1" />
            <Stop offset="1" stopColor={COLORS.accent2} stopOpacity="1" />
          </SvgLinearGradient>
        </Defs>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="rgba(255,255,255,0.06)"
          strokeWidth={stroke}
          fill="transparent"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="url(#ringGrad)"
          strokeWidth={stroke}
          fill="transparent"
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={StyleSheet.absoluteFillObject}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={s.ringLabel}>READINESS</Text>
          <Text style={[s.ringValue, { color }]}>{pct}</Text>
          <Text style={[s.ringTier, { color }]}>{readinessTier(pct).label}</Text>
        </View>
      </View>
    </View>
  );
}

// ─── Sparkline ──────────────────────────────────────────
function Sparkline({
  data,
  color,
  width = 64,
  height = 22,
}: {
  data: number[];
  color: string;
  width?: number;
  height?: number;
}) {
  if (data.length < 2) {
    return <View style={{ width, height }} />;
  }
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const stepX = width / (data.length - 1);
  const points = data
    .map((v, i) => {
      const x = i * stepX;
      const y = height - ((v - min) / range) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <Svg width={width} height={height}>
      <Polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </Svg>
  );
}

// ─── Animated macro bar ─────────────────────────────────
function MacroBar({
  label, value, goal, color,
}: { label: string; value: number; goal: number; color: string }) {
  const pct = goal > 0 ? clamp01(value / goal) : 0;
  const width = useSharedValue(0);
  useEffect(() => {
    width.value = withTiming(pct, { duration: 800, easing: Easing.out(Easing.cubic) });
  }, [pct]);
  const animStyle = useAnimatedStyle(() => ({
    width: `${width.value * 100}%`,
  }));
  return (
    <View style={s.macroRow}>
      <View style={s.macroLabelCol}>
        <Text style={s.macroLabel}>{label}</Text>
        <Text style={s.macroValue}>
          {Math.round(value)}<Text style={s.macroGoal}>/{goal}g</Text>
        </Text>
      </View>
      <View style={s.macroTrack}>
        <Animated.View
          style={[
            { height: '100%', borderRadius: 4, backgroundColor: color },
            animStyle,
          ]}
        />
      </View>
    </View>
  );
}

// ─── Main Dashboard ─────────────────────────────────────
export default function DashboardScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [hasNotif, setHasNotif] = useState(false);
  const [muscleRecovery, setMuscleRecovery] = useState<MuscleRec[]>([]);
  const [weekSchedule, setWeekSchedule] = useState<Record<DayKey, ScheduleItem[]>>({
    mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [],
  });
  const [plateauCount, setPlateauCount] = useState<number | null>(null);
  const [history, setHistory] = useState<{
    workouts: number[]; kcal_burned: number[]; sleep_min: number[]; readiness: number[];
  } | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [initialLoading, setInitialLoading] = useState(true);
  const { data: hc } = useHealthToday({ autoSync: true });

  const fetchAll = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      if (!token) { setInitialLoading(false); return; }
      const h = { Authorization: `Bearer ${token}` };
      const [dashRes, recRes, schedRes, notifRes, plateauRes, histRes] = await Promise.all([
        fetch(`${BACKEND_URL}/api/dashboard`, { headers: h }),
        fetch(`${BACKEND_URL}/api/recovery`, { headers: h }).catch(() => null),
        fetch(`${BACKEND_URL}/api/schedule`, { headers: h }).catch(() => null),
        fetch(`${BACKEND_URL}/api/notifications/unread-count`, { headers: h }).catch(() => null),
        fetch(`${BACKEND_URL}/api/insights/plateaus?weeks=8`, { headers: h }).catch(() => null),
        fetch(`${BACKEND_URL}/api/insights/history?days=7`, { headers: h }).catch(() => null),
      ]);
      if (dashRes.ok) setData(await dashRes.json());
      if (recRes && recRes.ok) {
        const r = await recRes.json();
        setMuscleRecovery(r.muscles || r || []);
      }
      if (schedRes && schedRes.ok) {
        const sd = await schedRes.json();
        const parsed: Record<DayKey, ScheduleItem[]> = {
          mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [],
        };
        const src = sd?.schedule || {};
        for (const k of DAY_KEYS) {
          const raw = src[k];
          if (Array.isArray(raw)) parsed[k] = raw;
          else if (raw && typeof raw === 'object') parsed[k] = [raw];
          else parsed[k] = [];
        }
        setWeekSchedule(parsed);
      }
      if (notifRes && notifRes.ok) {
        const n = await notifRes.json();
        setHasNotif((n.unread || 0) > 0);
      }
      if (plateauRes && plateauRes.ok) {
        const p = await plateauRes.json();
        setPlateauCount((p.alerts || p.plateaus || []).length || 0);
      }
      if (histRes && histRes.ok) {
        const h2 = await histRes.json();
        setHistory({
          workouts: h2.workouts || [],
          kcal_burned: h2.kcal_burned || [],
          sleep_min: h2.sleep_min || [],
          readiness: h2.readiness || [],
        });
      }
    } catch (e) { console.log(e); }
    finally { setInitialLoading(false); }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);
  useFocusEffect(useCallback(() => { fetchAll(); }, [fetchAll]));

  const onRefresh = useCallback(async () => {
    setRefreshing(true); await fetchAll(); setRefreshing(false);
  }, [fetchAll]);

  // ── Derived values ──
  const goals = data?.nutrition_goals || { calories: 2100, protein: 160, carbs: 210, fat: 70 };
  const ate = {
    cal: Math.round(data?.today_calories || 0),
    p: Math.round(data?.today_protein || 0),
    c: Math.round(data?.today_carbs || 0),
    f: Math.round(data?.today_fat || 0),
  };
  const recoveryPct = typeof data?.recovery_pct === 'number'
    ? Math.round(Math.max(0, Math.min(1, data.recovery_pct)) * 100)
    : 85;
  const tier = readinessTier(recoveryPct);
  const sleepMin = hc.sleep_total_min || 0;
  const restingHr = hc.resting_hr ?? null;
  const greetingMsg = adaptiveGreeting(recoveryPct, sleepMin, restingHr);

  // 7-day date strip centered on today
  const dateStrip = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today); d.setDate(today.getDate() + i - 3); return d;
    });
  }, []);
  const selectedActivities = useMemo<ScheduleItem[]>(() => {
    return weekSchedule[dateToKey(selectedDate)] || [];
  }, [selectedDate, weekSchedule]);

  // Recovery 3-bucket summary
  const recBuckets = useMemo(() => {
    const r = { recovered: 0, recovering: 0, fatigued: 0 };
    muscleRecovery.forEach((m) => {
      const hrs = m.ready_in_hours ?? 0;
      if (m.status === 'ready') r.recovered += 1;
      else if (hrs < 24) r.recovering += 1;
      else r.fatigued += 1;
    });
    if (muscleRecovery.length === 0) return { recovered: 12, recovering: 0, fatigued: 0 };
    return r;
  }, [muscleRecovery]);

  // ── AI Insights (rule-based, contextual) ──
  const insights = useMemo(() => {
    const out: { icon: any; color: string; text: string }[] = [];
    if (sleepMin >= 420) {
      out.push({
        icon: 'bed' as const,
        color: '#A78BFA',
        text: 'Qualidade do sono melhorou a recuperação em ~11%.',
      });
    } else if (sleepMin > 0 && sleepMin < 360) {
      out.push({
        icon: 'moon' as const,
        color: COLORS.bad,
        text: 'Sono abaixo de 6h — atenção à recuperação hoje.',
      });
    }
    if (recoveryPct < 50) {
      out.push({
        icon: 'pulse' as const,
        color: COLORS.bad,
        text: 'Sequência de alta intensidade reduziu sua recuperação.',
      });
    } else if (recoveryPct >= 80) {
      out.push({
        icon: 'flash' as const,
        color: COLORS.accent,
        text: 'Capacidade elevada — ótimo dia para PR.',
      });
    }
    if (ate.p < goals.protein * 0.5 && goals.protein > 0) {
      out.push({
        icon: 'nutrition' as const,
        color: COLORS.accent2,
        text: 'Ingestão de proteína abaixo da meta diária.',
      });
    }
    if (plateauCount != null && plateauCount > 0) {
      out.push({
        icon: 'trending-down' as const,
        color: COLORS.warn,
        text: `${plateauCount} exercício(s) com progressão estagnada.`,
      });
    } else if (plateauCount === 0) {
      out.push({
        icon: 'trending-up' as const,
        color: COLORS.accent,
        text: 'Nenhum platô detectado esta semana.',
      });
    }
    if (out.length === 0) {
      out.push({
        icon: 'sparkles' as const,
        color: COLORS.accent2,
        text: 'Sistema coletando dados para gerar insights personalizados.',
      });
    }
    return out;
  }, [sleepMin, recoveryPct, ate.p, goals.protein, plateauCount]);

  // ── Weekly trends ──
  // Sparklines use REAL daily series from /api/insights/history. We fall back to
  // a flat synthetic shape only when no data has been recorded yet so the tile
  // never renders an empty SVG.
  const flatFallback = (target: number) =>
    [0.92, 0.95, 0.98, 1.0, 0.97, 0.99, 1.0].map((m) => Math.max(0, target * m));

  const workoutsArr = history?.workouts?.length ? history.workouts : flatFallback(0);
  const kcalArr = history?.kcal_burned?.length ? history.kcal_burned : flatFallback(0);
  const sleepArr = history?.sleep_min?.length ? history.sleep_min : flatFallback(sleepMin || 0);
  const readinessArr = history?.readiness?.length ? history.readiness : flatFallback(recoveryPct);

  const sumWorkouts = workoutsArr.reduce((a, b) => a + b, 0);
  const sumKcal = kcalArr.reduce((a, b) => a + b, 0);
  // Sleep tile shows the AVERAGE across days where we have data (not zero days).
  const sleepNonZero = sleepArr.filter((v) => v > 0);
  const avgSleepMin = sleepNonZero.length
    ? Math.round(sleepNonZero.reduce((a, b) => a + b, 0) / sleepNonZero.length)
    : 0;
  // Score = today's readiness (which is the last entry of the array).
  const todayReadiness = readinessArr.length
    ? readinessArr[readinessArr.length - 1]
    : recoveryPct;

  const weekTrends = {
    workouts: { val: sumWorkouts, sparkline: workoutsArr },
    calories: { val: sumKcal, sparkline: kcalArr },
    sleep: { val: avgSleepMin, sparkline: sleepArr },
    score: { val: todayReadiness, sparkline: readinessArr },
  };

  if (initialLoading) {
    return <SafeScreen><DashboardSkeleton /></SafeScreen>;
  }

  // Selected day label
  const today0 = new Date(); today0.setHours(0, 0, 0, 0);
  const sel0 = new Date(selectedDate); sel0.setHours(0, 0, 0, 0);
  const diff = Math.round((sel0.getTime() - today0.getTime()) / 86400000);
  const monShort = sel0.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  const selLabel = diff === 0 ? `Hoje, ${sel0.getDate()} ${monShort}`
    : diff === -1 ? `Ontem, ${sel0.getDate()} ${monShort}`
    : diff === 1 ? `Amanhã, ${sel0.getDate()} ${monShort}`
    : `${DAY_SHORT[dateToKey(sel0)]}, ${sel0.getDate()} ${monShort}`;

  // Plan helpers
  const planIcon = (t?: string): any => t === 'running' ? 'walk' : t === 'rest' ? 'bed' : 'barbell';
  const planTitle = (it: ScheduleItem) =>
    it.type === 'workout' ? (it.workout_name || 'Treino') :
    it.type === 'running' ? 'Corrida' : 'Descanso';
  const planSubtitle = (it: ScheduleItem) =>
    it.type === 'workout' ? '~ 45–60 min · força' :
    it.type === 'running' ? '~ 30 min · cardio' : 'Recuperação ativa';

  return (
    <SafeScreen>
      <View style={{ flex: 1, backgroundColor: COLORS.bg1 }}>
        {/* Ambient gradients */}
        <LinearGradient
          colors={[COLORS.bg0, COLORS.bg1, '#000000']}
          locations={[0, 0.5, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <View style={[s.haloLeft, { backgroundColor: tier.color }]} pointerEvents="none" />

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={s.scrollContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}
          showsVerticalScrollIndicator={false}
        >
          {/* ─── HEADER ─── */}
          <View style={s.header}>
            <View style={{ flex: 1 }}>
              <Text style={s.greeting}>
                Olá, <Text style={{ color: COLORS.accent2 }}>
                  {user?.name?.split(' ')[0] || 'Atleta'}
                </Text>
              </Text>
              <Text style={s.greetingSub}>{greetingMsg}</Text>
            </View>
            <TouchableOpacity
              testID="streak-chip"
              activeOpacity={0.85}
              style={s.streakChip}
              onPress={() => router.push('/achievements')}
            >
              <Ionicons name="flame" size={14} color="#FB923C" />
              <Text style={s.streakNum}>{data?.streak || 0}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="header-bell"
              style={s.bellBtn}
              onPress={() => router.push('/notifications')}
              activeOpacity={0.85}
            >
              <Ionicons name="notifications-outline" size={20} color="#FFF" />
              {hasNotif && <View style={s.bellDot} />}
            </TouchableOpacity>
          </View>

          {/* ─── AÇÕES RÁPIDAS ─── */}
          <View style={s.quickActionsCard}>
            <View style={s.quickActionsHeader}>
              <Ionicons name="flash" size={13} color={COLORS.accent2} />
              <Text style={s.quickActionsTitle}>Ações Rápidas</Text>
            </View>
            <View style={s.quickActionsGrid}>
              <TouchableOpacity
                style={s.quickActionBtn}
                activeOpacity={0.85}
                onPress={() => router.push('/medidas')}
                testID="dash-qa-medidas"
              >
                <View style={[s.quickActionIcon, { backgroundColor: 'rgba(0,229,255,0.15)', borderColor: 'rgba(0,229,255,0.40)' }]}>
                  <Ionicons name="scale" size={18} color="#00E5FF" />
                </View>
                <Text style={s.quickActionLbl}>Medidas</Text>
                <Text style={s.quickActionSub}>Corporais</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={s.quickActionBtn}
                activeOpacity={0.85}
                onPress={() => router.push('/(tabs)/nutrition')}
                testID="dash-qa-meal"
              >
                <View style={[s.quickActionIcon, { backgroundColor: 'rgba(0,245,176,0.15)', borderColor: 'rgba(0,245,176,0.40)' }]}>
                  <Ionicons name="restaurant" size={18} color="#00F5B0" />
                </View>
                <Text style={s.quickActionLbl}>Refeição</Text>
                <Text style={s.quickActionSub}>Registrar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={s.quickActionBtn}
                activeOpacity={0.85}
                onPress={() => router.push('/(tabs)/perfil')}
                testID="dash-qa-profile"
              >
                <View style={[s.quickActionIcon, { backgroundColor: 'rgba(167,139,250,0.15)', borderColor: 'rgba(167,139,250,0.40)' }]}>
                  <Ionicons name="person" size={18} color="#A78BFA" />
                </View>
                <Text style={s.quickActionLbl}>Perfil</Text>
                <Text style={s.quickActionSub}>Identidade</Text>
              </TouchableOpacity>
            </View>
          </View>
          <View style={[s.card, s.heroCard, { borderColor: `${tier.color}40` }]}>
            <View style={s.heroTopRow}>
              <Text style={s.heroEyebrow}>PERFORMANCE</Text>
              <View style={[s.heroPill, { borderColor: tier.color }]}>
                <View style={[s.heroPillDot, { backgroundColor: tier.color }]} />
                <Text style={[s.heroPillText, { color: tier.color }]}>{tier.label}</Text>
              </View>
            </View>
            <View style={s.heroBody}>
              <ReadinessRing pct={recoveryPct} color={tier.color} />
            </View>
            <View style={s.heroRecRow}>
              <View style={s.heroRecIconBox}>
                <Ionicons name="sparkles" size={14} color={COLORS.accent2} />
              </View>
              <Text style={s.heroRecText}>{tier.recommendation}</Text>
            </View>
          </View>

          {/* ─── INLINE METRICS ─── */}
          <View style={s.metricsBar}>
            <InlineMetric
              icon="moon-outline"
              label="Sono"
              value={sleepMin > 0
                ? `${Math.floor(sleepMin / 60)}h ${(sleepMin % 60).toString().padStart(2, '0')}m`
                : '—'}
            />
            <View style={s.metricSep} />
            <InlineMetric
              icon="heart-outline"
              label="FC"
              value={restingHr != null ? `${restingHr} bpm` : '—'}
            />
            <View style={s.metricSep} />
            <InlineMetric
              icon="footsteps-outline"
              label="Passos"
              value={hc.steps > 0 ? hc.steps.toLocaleString('pt-BR') : '—'}
            />
            <View style={s.metricSep} />
            <InlineMetric
              icon="pulse-outline"
              label="Recovery"
              value={`${recoveryPct}%`}
              tone={tier.color}
            />
          </View>

          {/* ─── AI INSIGHTS FEED ─── */}
          <View style={[s.card, s.insightCard]}>
            <View style={s.cardTitleRow}>
              <View style={s.cardTitleLeft}>
                <View style={s.aiBadge}>
                  <Ionicons name="sparkles" size={11} color="#000" />
                </View>
                <Text style={s.cardTitle}>AI Insights</Text>
              </View>
              <TouchableOpacity
                onPress={() => router.push('/coach-chat')}
                activeOpacity={0.8}
              >
                <Text style={s.linkText}>Coach AI →</Text>
              </TouchableOpacity>
            </View>
            <View style={{ gap: 10, marginTop: 14 }}>
              {insights.map((ins, i) => (
                <View key={i} style={s.insightRow}>
                  <View style={[s.insightIconBox, { backgroundColor: `${ins.color}1A`, borderColor: `${ins.color}40` }]}>
                    <Ionicons name={ins.icon} size={14} color={ins.color} />
                  </View>
                  <Text style={s.insightText} numberOfLines={2}>{ins.text}</Text>
                </View>
              ))}
            </View>
          </View>

          {/* ─── TODAY'S PLAN ─── */}
          <View style={[s.card, s.planCard]}>
            <View style={s.cardTitleRow}>
              <View>
                <Text style={s.cardTitle}>Plano do Dia</Text>
                <Text style={s.cardSubtitle}>{selLabel}</Text>
              </View>
              <TouchableOpacity onPress={() => router.push('/calendar')} activeOpacity={0.7}>
                <Text style={s.linkText}>Calendário →</Text>
              </TouchableOpacity>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginTop: 12 }}
              contentContainerStyle={{ gap: 8 }}
            >
              {dateStrip.map((d) => {
                const active = d.toDateString() === selectedDate.toDateString();
                const isToday = d.toDateString() === new Date().toDateString();
                return (
                  <TouchableOpacity
                    key={d.toISOString()}
                    onPress={() => setSelectedDate(d)}
                    style={[s.dayPill, active && s.dayPillActive]}
                    activeOpacity={0.85}
                  >
                    <Text style={[s.dayPillLabel, active && s.dayPillLabelActive]}>
                      {DAY_SHORT[dateToKey(d)]}
                    </Text>
                    <Text style={[s.dayPillNum, active && s.dayPillNumActive]}>
                      {d.getDate()}
                    </Text>
                    {isToday && !active && <View style={s.dayPillTodayDot} />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={{ marginTop: 14 }}>
              {selectedActivities.length > 0 ? (
                <View style={{ gap: 8 }}>
                  {selectedActivities.map((act, idx) => (
                    <TouchableOpacity
                      key={`${act.type}-${idx}`}
                      activeOpacity={0.85}
                      onPress={() => {
                        if (act.type === 'workout') router.push('/(tabs)/treinos');
                        else if (act.type === 'running') router.push('/(tabs)/corrida');
                      }}
                      style={s.planItem}
                    >
                      <View style={s.planIconBox}>
                        <Ionicons name={planIcon(act.type)} size={22} color={COLORS.accent} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.planTitle}>{planTitle(act)}</Text>
                        <Text style={s.planSubtitle}>{planSubtitle(act)}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
                    </TouchableOpacity>
                  ))}
                </View>
              ) : (
                <View style={s.planEmpty}>
                  <Ionicons name="calendar-outline" size={20} color={COLORS.textMuted} />
                  <Text style={s.planEmptyText}>Sem atividade neste dia</Text>
                  <TouchableOpacity
                    style={s.planScheduleBtn}
                    onPress={() => router.push('/calendar')}
                    activeOpacity={0.85}
                  >
                    <Text style={s.planScheduleBtnText}>Agendar treino</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>

          {/* ─── NUTRITION ─── */}
          <View style={[s.card, s.nutCard]}>
            <View style={s.cardTitleRow}>
              <Text style={s.cardTitle}>Nutrição</Text>
              <TouchableOpacity onPress={() => router.push('/(tabs)/nutrition')} activeOpacity={0.7}>
                <Text style={s.linkText}>Detalhes →</Text>
              </TouchableOpacity>
            </View>
            <View style={s.nutBigRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.nutCalNum}>
                  {ate.cal.toLocaleString('pt-BR')}
                  <Text style={s.nutCalGoal}> / {goals.calories.toLocaleString('pt-BR')}</Text>
                </Text>
                <Text style={s.nutCalLbl}>kcal hoje</Text>
              </View>
              <View style={s.nutPctBox}>
                <Text style={s.nutPctNum}>
                  {goals.calories > 0
                    ? Math.round(clamp01(ate.cal / goals.calories) * 100)
                    : 0}%
                </Text>
                <Text style={s.nutPctLbl}>da meta</Text>
              </View>
            </View>
            <View style={{ marginTop: 18, gap: 14 }}>
              <MacroBar label="Proteína" value={ate.p} goal={goals.protein} color={COLORS.accent} />
              <MacroBar label="Carbo" value={ate.c} goal={goals.carbs} color={COLORS.accent2} />
              <MacroBar label="Gordura" value={ate.f} goal={goals.fat} color="#A78BFA" />
            </View>

            {/* DISTRIBUIÇÃO DE MACROS — moved from Nutrição screen */}
            {(() => {
              const pK = ate.p * 4, cK = ate.c * 4, fK = ate.f * 9;
              const tot = pK + cK + fK;
              if (tot <= 1) return null;
              const pP = Math.round((pK / tot) * 100);
              const cP = Math.round((cK / tot) * 100);
              const fP = Math.max(0, 100 - pP - cP);
              return (
                <View style={{ marginTop: 18 }}>
                  <Text style={s.nutDistLabel}>DISTRIBUIÇÃO DE MACROS</Text>
                  <View style={s.nutDistBar}>
                    {pP > 4 && (
                      <View style={[s.nutDistSeg, { backgroundColor: COLORS.accent, width: `${pP}%` }]}>
                        <Text style={s.nutDistSegText}>{pP}%</Text>
                      </View>
                    )}
                    {cP > 4 && (
                      <View style={[s.nutDistSeg, { backgroundColor: COLORS.accent2, width: `${cP}%` }]}>
                        <Text style={s.nutDistSegText}>{cP}%</Text>
                      </View>
                    )}
                    {fP > 4 && (
                      <View style={[s.nutDistSeg, { backgroundColor: '#A78BFA', width: `${fP}%` }]}>
                        <Text style={s.nutDistSegText}>{fP}%</Text>
                      </View>
                    )}
                  </View>
                </View>
              );
            })()}
          </View>

          {/* ─── RECOVERY SUMMARY ─── */}
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => router.push('/recovery-detail')}
            style={[s.card, s.recCard]}
          >
            <View style={s.cardTitleRow}>
              <Text style={s.cardTitle}>Recuperação</Text>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </View>
            <View style={s.recBuckets}>
              <RecoveryBucket
                count={recBuckets.recovered}
                label="Recuperados"
                color={COLORS.accent}
              />
              <RecoveryBucket
                count={recBuckets.recovering}
                label="Em recup."
                color={COLORS.warn}
              />
              <RecoveryBucket
                count={recBuckets.fatigued}
                label="Fadigados"
                color={COLORS.bad}
              />
            </View>
          </TouchableOpacity>

          {/* ─── WEEKLY PERFORMANCE TRENDS ─── */}
          <View style={[s.card, s.weeklyCard]}>
            <View style={s.cardTitleRow}>
              <Text style={s.cardTitle}>Análise Semanal</Text>
              <TouchableOpacity onPress={() => router.push('/(tabs)/progress')} activeOpacity={0.7}>
                <Text style={s.linkText}>Análise →</Text>
              </TouchableOpacity>
            </View>
            <View style={s.trendsGrid}>
              <TrendTile
                label="Treinos"
                value={String(weekTrends.workouts.val)}
                spark={weekTrends.workouts.sparkline}
                color={COLORS.accent}
              />
              <TrendTile
                label="Kcal queim."
                value={weekTrends.calories.val > 0
                  ? `${(weekTrends.calories.val / 1000).toFixed(1)}k`
                  : '—'}
                spark={weekTrends.calories.sparkline}
                color="#FB923C"
              />
              <TrendTile
                label="Sono médio"
                value={weekTrends.sleep.val > 0
                  ? `${Math.floor(weekTrends.sleep.val / 60)}h${(weekTrends.sleep.val % 60).toString().padStart(2, '0')}`
                  : '—'}
                spark={weekTrends.sleep.sparkline}
                color="#A78BFA"
              />
              <TrendTile
                label="Score"
                value={`${recoveryPct}`}
                spark={weekTrends.score.sparkline}
                color={COLORS.accent2}
              />
            </View>
          </View>

          <View style={{ height: 24 }} />
        </ScrollView>
      </View>
    </SafeScreen>
  );
}

// ─── Sub-widgets ────────────────────────────────────────

function InlineMetric({
  icon, label, value, tone,
}: { icon: any; label: string; value: string; tone?: string }) {
  return (
    <View style={s.metricCell}>
      <Ionicons name={icon} size={14} color={tone || COLORS.accent2} />
      <Text style={[s.metricValue, tone && { color: tone }]}>{value}</Text>
      <Text style={s.metricLabel}>{label}</Text>
    </View>
  );
}

function RecoveryBucket({
  count, label, color,
}: { count: number; label: string; color: string }) {
  return (
    <View style={[s.recBucket, { borderColor: `${color}30` }]}>
      <Text style={[s.recBucketNum, { color }]}>{count}</Text>
      <Text style={s.recBucketLbl}>{label}</Text>
      <View style={[s.recBucketBar, { backgroundColor: color }]} />
    </View>
  );
}

function TrendTile({
  label, value, spark, color,
}: { label: string; value: string; spark: number[]; color: string }) {
  return (
    <View style={s.trendTile}>
      <Text style={s.trendLbl}>{label}</Text>
      <Text style={[s.trendVal, { color }]}>{value}</Text>
      <Sparkline data={spark} color={color} width={80} height={20} />
    </View>
  );
}

// ─── Styles ─────────────────────────────────────────────
const s = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 32,
  },
  haloLeft: {
    position: 'absolute',
    top: -120,
    left: -120,
    width: 360,
    height: 360,
    borderRadius: 180,
    opacity: 0.08,
  },

  // ── Header ──
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 18,
    paddingTop: 4,
  },
  greeting: {
    color: COLORS.text,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  greetingSub: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '500',
    marginTop: 4,
    letterSpacing: 0.1,
  },
  streakChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(251,146,60,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(251,146,60,0.25)',
  },
  streakNum: { color: '#FB923C', fontSize: 13, fontWeight: '900' },
  bellBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellDot: {
    position: 'absolute', top: 8, right: 8,
    width: 8, height: 8, borderRadius: 4,
    backgroundColor: COLORS.bad,
    borderWidth: 1.5, borderColor: COLORS.bg1,
  },

  // ── Cards ──
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 22,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
  },
  cardTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitleLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  cardSubtitle: { color: COLORS.textMuted, fontSize: 12, fontWeight: '500', marginTop: 2 },
  linkText: { color: COLORS.accent2, fontSize: 12, fontWeight: '700' },

  // ── Hero card ──
  heroCard: {
    paddingTop: 16,
    paddingBottom: 18,
    overflow: 'hidden',
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroEyebrow: {
    color: COLORS.textDim,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 2.5,
  },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  heroPillDot: { width: 6, height: 6, borderRadius: 3 },
  heroPillText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  heroBody: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  ringLabel: {
    color: COLORS.textDim,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 3.5,
    marginBottom: 4,
  },
  ringValue: {
    fontSize: 56,
    fontWeight: '900',
    letterSpacing: -3,
    lineHeight: 60,
  },
  ringTier: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginTop: 2,
    textTransform: 'uppercase',
  },
  heroRecRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(0,229,255,0.04)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'rgba(0,229,255,0.10)',
    marginTop: 4,
  },
  heroRecIconBox: {
    width: 26, height: 26, borderRadius: 13,
    backgroundColor: 'rgba(0,229,255,0.12)',
    alignItems: 'center', justifyContent: 'center',
  },
  heroRecText: {
    flex: 1,
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 18,
  },

  // ── Metrics bar ──
  metricsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    paddingVertical: 14,
    paddingHorizontal: 8,
    marginBottom: 16,
  },
  metricCell: { flex: 1, alignItems: 'center', gap: 4 },
  metricValue: { color: COLORS.text, fontSize: 14, fontWeight: '800', marginTop: 2 },
  metricLabel: {
    color: COLORS.textDim,
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  metricSep: {
    width: 1,
    height: 30,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },

  // ── Insights ──
  insightCard: {},
  aiBadge: {
    width: 18,
    height: 18,
    borderRadius: 6,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  insightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.02)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  insightIconBox: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  insightText: { flex: 1, color: '#E2E8F0', fontSize: 13, fontWeight: '500', lineHeight: 18 },

  // ── Plan ──
  planCard: {},
  dayPill: {
    width: 50,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
  },
  dayPillActive: {
    backgroundColor: COLORS.accent2,
    borderColor: COLORS.accent2,
  },
  dayPillLabel: { color: COLORS.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 0.4 },
  dayPillLabelActive: { color: '#000814' },
  dayPillNum: { color: COLORS.text, fontSize: 16, fontWeight: '800', marginTop: 2 },
  dayPillNumActive: { color: '#000814' },
  dayPillTodayDot: {
    width: 4, height: 4, borderRadius: 2,
    backgroundColor: COLORS.accent2, marginTop: 4,
  },
  planItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(0,245,160,0.04)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(0,245,160,0.12)',
  },
  planIconBox: {
    width: 44, height: 44, borderRadius: 14,
    backgroundColor: 'rgba(0,245,160,0.12)',
    alignItems: 'center', justifyContent: 'center',
  },
  planTitle: { color: COLORS.text, fontSize: 14, fontWeight: '800' },
  planSubtitle: { color: COLORS.textMuted, fontSize: 12, fontWeight: '500', marginTop: 2 },
  planEmpty: { alignItems: 'center', paddingVertical: 18, gap: 6 },
  planEmptyText: { color: COLORS.textMuted, fontSize: 13, fontWeight: '500' },
  planScheduleBtn: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(0,229,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(0,229,255,0.25)',
  },
  planScheduleBtnText: { color: COLORS.accent2, fontSize: 12, fontWeight: '800' },

  // ── Nutrition ──
  nutCard: {},
  nutBigRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    gap: 12,
  },
  nutCalNum: {
    color: COLORS.text,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -1,
  },
  nutCalGoal: { color: COLORS.textDim, fontSize: 14, fontWeight: '500' },
  nutCalLbl: { color: COLORS.textMuted, fontSize: 11, fontWeight: '600', marginTop: 2 },

  // Macro Distribution (moved from Nutrição)
  nutDistLabel: { color: COLORS.textMuted, fontSize: 9, fontWeight: '800', letterSpacing: 1.2, marginBottom: 6 },
  nutDistBar: {
    flexDirection: 'row',
    height: 22, borderRadius: 11, overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  nutDistSeg: { height: '100%', justifyContent: 'center', alignItems: 'center' },
  nutDistSegText: { color: '#000', fontSize: 9, fontWeight: '900' },

  // QUICK ACTIONS (Ações Rápidas)
  quickActionsCard: {
    backgroundColor: 'rgba(13,18,28,0.75)',
    borderWidth: 1, borderColor: 'rgba(0,229,255,0.14)',
    borderRadius: 20, padding: 16,
  },
  quickActionsHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  quickActionsTitle: { color: '#FFF', fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  quickActionsGrid: { flexDirection: 'row', gap: 10 },
  quickActionBtn: {
    flex: 1, alignItems: 'center',
    paddingVertical: 12, paddingHorizontal: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.30)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)',
  },
  quickActionIcon: {
    width: 42, height: 42, borderRadius: 13,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, marginBottom: 8,
  },
  quickActionLbl: { color: '#FFF', fontSize: 12, fontWeight: '800' },
  quickActionSub: { color: '#71717A', fontSize: 9, fontWeight: '600', marginTop: 1 },
  nutPctBox: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(0,245,160,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(0,245,160,0.25)',
    alignItems: 'center',
  },
  nutPctNum: { color: COLORS.accent, fontSize: 18, fontWeight: '900' },
  nutPctLbl: { color: COLORS.textMuted, fontSize: 9, fontWeight: '700', letterSpacing: 0.4 },
  macroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  macroLabelCol: { width: 110 },
  macroLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700' },
  macroValue: { color: COLORS.text, fontSize: 14, fontWeight: '800', marginTop: 2 },
  macroGoal: { color: COLORS.textDim, fontSize: 11, fontWeight: '500' },
  macroTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.05)',
    overflow: 'hidden',
  },

  // ── Recovery ──
  recCard: {},
  recBuckets: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  recBucket: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.02)',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    overflow: 'hidden',
    position: 'relative',
  },
  recBucketNum: { fontSize: 26, fontWeight: '900', letterSpacing: -1 },
  recBucketLbl: { color: COLORS.textMuted, fontSize: 10, fontWeight: '700', textTransform: 'uppercase', marginTop: 2, letterSpacing: 0.4 },
  recBucketBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 3,
    opacity: 0.6,
  },

  // ── Weekly trends ──
  weeklyCard: {},
  trendsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 14,
  },
  trendTile: {
    width: '48%',
    backgroundColor: 'rgba(255,255,255,0.02)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    padding: 12,
    gap: 6,
  },
  trendLbl: { color: COLORS.textMuted, fontSize: 10, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  trendVal: { fontSize: 22, fontWeight: '900', letterSpacing: -0.5 },
});
