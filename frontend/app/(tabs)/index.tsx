/**
 * VythaLab — Dashboard (Início)
 * Translated from the Tailwind/Next.js reference into React Native.
 */
import {
  View, Text, StyleSheet, ScrollView, RefreshControl, TouchableOpacity,
  Modal, TextInput, Image, Alert,
} from 'react-native';
import SafeScreen from '../../components/SafeScreen';
import { DashboardSkeleton } from '../../components/Skeleton';
import { useToast } from '../../components/Toast';
import { haptic } from '../../lib/haptic';
import { useEffect, useState, useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { useRouter } from 'expo-router';
import { useAuth } from '../../context/AuthContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useHealthToday } from '../../hooks/useHealthToday';
import AdMobBanner from '../../components/AdMobBanner';
import ReadinessScoreCard from '../../components/ReadinessScoreCard';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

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
  level_name: string;
  xp: number;
  xp_to_next_level: number;
  nutrition_goals: { calories: number; protein: number; carbs: number; fat: number };
  recovery_pct?: number;
}

interface ScheduleItem {
  type: 'workout' | 'run' | 'mobility';
  title: string;
  subtitle?: string;
  workout_id?: string;
}

// ---------- Reusable card components ----------

type GradientPair = readonly [string, string];

function StatCard({
  title, value, subtitle, footer, gradient, footerColor = '#22C7FF',
}: {
  title: string;
  value: string;
  subtitle: string;
  footer: string;
  gradient: GradientPair;
  footerColor?: string;
}) {
  return (
    <View style={s.statCard}>
      <LinearGradient
        colors={gradient}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={s.statGradient}
      />
      <View style={{ position: 'relative', zIndex: 1 }}>
        <Text style={s.statTitle}>{title}</Text>
        <Text style={s.statValue}>{value}</Text>
        <Text style={s.statSubtitle}>{subtitle}</Text>
        <Text style={[s.statFooter, { color: footerColor }]}>{footer}</Text>
      </View>
    </View>
  );
}

function WorkoutItem({
  icon, title, subtitle, onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  onPress?: () => void;
}) {
  return (
    <TouchableOpacity style={s.workoutItem} onPress={onPress} activeOpacity={0.7}>
      <View style={s.workoutLeft}>
        <View style={s.workoutIcon}>
          <Ionicons name={icon} size={20} color="#22C7FF" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.workoutTitle}>{title}</Text>
          <Text style={s.workoutSubtitle}>{subtitle}</Text>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color="#3F3F46" />
    </TouchableOpacity>
  );
}

function MacroItem({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={s.macroLabel}>{label}</Text>
      <Text style={s.macroValue}>{value}</Text>
    </View>
  );
}

function SummaryCard({
  icon, value, label,
}: { icon: keyof typeof Ionicons.glyphMap; value: string; label: string }) {
  return (
    <View style={s.summaryCard}>
      <Ionicons name={icon} size={18} color="#22C7FF" />
      <Text style={s.summaryValue}>{value}</Text>
      <Text style={s.summaryLabel}>{label}</Text>
    </View>
  );
}

// ---------- Main screen ----------
export default function DashboardScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [hasNotif, setHasNotif] = useState(false);
  const [muscleRecovery, setMuscleRecovery] = useState<{ name: string; status: string }[]>([]);
  const [todaySchedule, setTodaySchedule] = useState<ScheduleItem[]>([]);
  const [plateauCount, setPlateauCount] = useState<number | null>(null);
  const toast = useToast();
  const [initialLoading, setInitialLoading] = useState(true);
  const { data: hc } = useHealthToday({ autoSync: true });

  const getToken = async () => await AsyncStorage.getItem('session_token');

  const fetchAll = async () => {
    try {
      const token = await getToken();
      if (!token) { setInitialLoading(false); return; }
      const h = { Authorization: `Bearer ${token}` };
      const [dashRes, recRes, schedRes, notifRes, plateauRes] = await Promise.all([
        fetch(`${BACKEND_URL}/api/dashboard`, { headers: h }),
        fetch(`${BACKEND_URL}/api/recovery`, { headers: h }).catch(() => null),
        fetch(`${BACKEND_URL}/api/schedule/today`, { headers: h }).catch(() => null),
        fetch(`${BACKEND_URL}/api/notifications/unread-count`, { headers: h }).catch(() => null),
        fetch(`${BACKEND_URL}/api/insights/plateaus?weeks=8`, { headers: h }).catch(() => null),
      ]);
      if (dashRes.ok) setData(await dashRes.json());
      if (recRes && recRes.ok) {
        const r = await recRes.json();
        setMuscleRecovery(r.muscles || r || []);
      }
      if (schedRes && schedRes.ok) {
        const sd = await schedRes.json();
        setTodaySchedule(Array.isArray(sd) ? sd : (sd.items || []));
      }
      if (notifRes && notifRes.ok) {
        const n = await notifRes.json();
        setHasNotif((n.unread || 0) > 0);
      }
      if (plateauRes && plateauRes.ok) {
        const p = await plateauRes.json();
        setPlateauCount((p.alerts || p.plateaus || []).length || null);
      }
    } catch (e) { console.log(e); }
    finally { setInitialLoading(false); }
  };

  useEffect(() => { fetchAll(); }, []);

  // Refetch dashboard on tab focus (returning from execution, nutrition, etc.)
  useFocusEffect(
    useCallback(() => {
      fetchAll();
    }, []),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  }, []);

  if (initialLoading) {
    return <SafeScreen><DashboardSkeleton /></SafeScreen>;
  }

  // ── data adapters ──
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
  const recoverySub = recoveryPct >= 75 ? 'Ótimo' : recoveryPct >= 50 ? 'Moderado' : 'Baixo';
  const recoveryFooter = recoveryPct >= 75 ? 'Pronto para treinar'
    : recoveryPct >= 50 ? 'Treino moderado' : 'Foco em recuperação';

  // Sleep
  const sleepMin = hc.sleep_total_min || 0;
  const sleepValue = sleepMin > 0
    ? `${Math.floor(sleepMin / 60)}h ${(sleepMin % 60).toString().padStart(2, '0')}m`
    : '—';
  const sleepSub = hc.sleep_score != null
    ? (hc.sleep_score >= 75 ? 'Boa qualidade' : hc.sleep_score >= 50 ? 'Regular' : 'Baixa')
    : 'Sem dados';
  const sleepFooter = sleepMin > 0 ? 'Última noite' : 'Conectar relógio';

  // Steps
  const stepGoal = hc.step_goal || 10000;
  const stepsValue = hc.steps > 0
    ? hc.steps.toLocaleString('pt-BR')
    : '—';
  const stepsSub = `Meta ${stepGoal.toLocaleString('pt-BR')}`;

  // HR
  const hrValue = hc.resting_hr != null ? String(hc.resting_hr) : '—';
  const hrFooter = hc.resting_hr != null
    ? (hc.resting_hr < 65 ? 'Saudável' : hc.resting_hr < 80 ? 'Normal' : 'Elevado')
    : 'Conectar relógio';

  // Schedule items (default fallback)
  const scheduleItems: ScheduleItem[] = todaySchedule.length > 0 ? todaySchedule : [];

  // Muscle recovery — fallback list
  const muscleList = muscleRecovery.length > 0
    ? muscleRecovery.slice(0, 5)
    : [
        { name: 'Peito', status: 'ready' },
        { name: 'Costas', status: 'ready' },
        { name: 'Bíceps', status: 'ready' },
        { name: 'Tríceps', status: 'ready' },
        { name: 'Quadríceps', status: 'ready' },
      ];

  // Week summary derived
  const wkWorkouts = data?.workouts_this_week ?? 0;
  const wkKcal = data?.weekly_calories_burned
    ? data.weekly_calories_burned.toLocaleString('pt-BR')
    : '—';
  const wkDur = data?.total_duration_week_min
    ? `${Math.floor(data.total_duration_week_min / 60)}h`
    : '—';
  const wkAdh = data?.adherence_week_pct != null ? `${data.adherence_week_pct}%` : '—';

  return (
    <SafeScreen>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        {/* Top radial glow */}
        <LinearGradient
          colors={['#0b1f3a', '#000000']}
          locations={[0, 0.45]}
          start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }}
          style={s.bgGlow}
          pointerEvents="none"
        />

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={s.scrollContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}
        >
          {/* HEADER */}
          <View style={s.header}>
            <View style={s.brandRow}>
              <View style={s.brandLogoCircle}>
                <Image source={require('../../assets/images/icon.png')} style={s.brandLogoImg} resizeMode="contain" />
              </View>
              <Text style={s.brandText}>VythaLab</Text>
            </View>
            <TouchableOpacity
              testID="header-bell"
              style={s.bellButton}
              onPress={() => router.push('/notifications')}
              activeOpacity={0.85}
            >
              <Ionicons name="notifications" size={20} color="#FFFFFF" />
              {hasNotif && <View style={s.bellDot} />}
            </TouchableOpacity>
          </View>

          {/* GREETING */}
          <View style={s.greetRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.greeting}>
                Olá, {user?.name?.split(' ')[0] || 'Atleta'} <Text style={s.wave}>👋</Text>
              </Text>
              <Text style={s.subGreeting}>Foco hoje, evolução sempre.</Text>
            </View>
            <TouchableOpacity
              style={s.streakPill}
              onPress={() => router.push('/achievements')}
              activeOpacity={0.85}
            >
              <View style={s.streakIconBg}>
                <Ionicons name="flame" size={20} color="#F97316" />
              </View>
              <View>
                <Text style={s.streakNum}>{data?.streak || 0}</Text>
                <Text style={s.streakLabel}>dias sequência</Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* TOP STATS */}
          <View style={s.statsGrid}>
            <StatCard
              title="Recovery"
              value={`${recoveryPct}%`}
              subtitle={recoverySub}
              footer={recoveryFooter}
              gradient={['#34D399', '#22D3EE']}
            />
            <StatCard
              title="Sono"
              value={sleepValue}
              subtitle={sleepSub}
              footer={sleepFooter}
              gradient={['#8B5CF6', '#6366F1']}
            />
            <StatCard
              title="Passos"
              value={stepsValue}
              subtitle={stepsSub}
              footer="Hoje"
              gradient={['#22D3EE', '#3B82F6']}
            />
            <StatCard
              title="Freq. Cardíaca"
              value={hrValue}
              subtitle="bpm repouso"
              footer={hrFooter}
              gradient={['#EF4444', '#EC4899']}
            />
          </View>

          {/* AI COACH */}
          <TouchableOpacity
            testID="coach-cta"
            activeOpacity={0.85}
            onPress={() => router.push('/coach-chat')}
          >
            <LinearGradient
              colors={['#08131f', '#071e30', '#071017']}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
              style={s.coachBanner}
            >
              <View style={s.coachLeft}>
                <LinearGradient
                  colors={['#06B6D4', '#7C3AED']}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                  style={s.coachIconBox}
                >
                  <Ionicons name="sparkles" size={28} color="#FFF" />
                </LinearGradient>
                <View style={{ flex: 1 }}>
                  <View style={s.coachTitleRow}>
                    <Text style={s.coachTitle}>Coach AI</Text>
                    <View style={s.coachBadge}>
                      <Text style={s.coachBadgeText}>Novo</Text>
                    </View>
                  </View>
                  <Text style={s.coachDesc}>
                    Pergunte sobre treinos, nutrição,{'\n'}recuperação e performance.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#71717A" />
            </LinearGradient>
          </TouchableOpacity>

          {/* PLAN + NUTRITION */}
          <View style={s.twoCol}>
            {/* PLAN */}
            <View style={[s.col, s.bigCard]}>
              <View style={s.bigCardHeader}>
                <Text style={s.bigCardTitle}>Plano</Text>
                <TouchableOpacity onPress={() => router.push('/calendar')}>
                  <Text style={s.linkText}>Ver tudo</Text>
                </TouchableOpacity>
              </View>
              <View style={{ marginTop: 16, gap: 16 }}>
                {scheduleItems.length > 0 ? (
                  scheduleItems.slice(0, 3).map((item, i) => (
                    <WorkoutItem
                      key={i}
                      icon={item.type === 'run' ? 'walk' : item.type === 'mobility' ? 'body' : 'barbell'}
                      title={item.title}
                      subtitle={item.subtitle || ''}
                      onPress={() => item.workout_id ? router.push(`/start-workout?id=${item.workout_id}` as any) : router.push('/calendar')}
                    />
                  ))
                ) : (
                  <>
                    <WorkoutItem icon="barbell" title="Sem treino" subtitle="Agende no calendário" onPress={() => router.push('/calendar')} />
                  </>
                )}
              </View>
            </View>

            {/* NUTRITION */}
            <View style={[s.col, s.bigCard]}>
              <Text style={s.bigCardTitle}>Nutrição Hoje</Text>
              <View style={s.nutRingWrap}>
                <LinearGradient
                  colors={['#22D3EE', '#FBBF24', '#A78BFA']}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                  style={s.nutRingOuter}
                >
                  <View style={s.nutRingInner}>
                    <Text style={s.nutCal}>{ate.cal.toLocaleString('pt-BR')}</Text>
                    <Text style={s.nutCalGoal}>/ {goals.calories.toLocaleString('pt-BR')} kcal</Text>
                  </View>
                </LinearGradient>
              </View>
              <View style={s.macrosRow}>
                <MacroItem label="Proteína" value={`${ate.p}/${goals.protein}g`} />
                <MacroItem label="Carbo" value={`${ate.c}/${goals.carbs}g`} />
                <MacroItem label="Gordura" value={`${ate.f}/${goals.fat}g`} />
              </View>
            </View>
          </View>

          {/* RECOVERY + PLATEAU */}
          <View style={s.twoCol}>
            {/* Recovery list */}
            <View style={[s.col, s.bigCard]}>
              <View style={s.bigCardHeader}>
                <Text style={s.bigCardTitle}>Recuperação</Text>
                <TouchableOpacity onPress={() => router.push('/(tabs)/progress')}>
                  <Text style={s.linkText}>Ver tudo</Text>
                </TouchableOpacity>
              </View>
              <View style={{ marginTop: 16, gap: 14 }}>
                {muscleList.map((m) => (
                  <View key={m.name} style={s.muscleRow}>
                    <Text style={s.muscleName}>{m.name}</Text>
                    <View style={s.readyTag}>
                      <View style={s.readyDot} />
                      <Text style={s.readyText}>Pronto</Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>

            {/* Plateau Detector */}
            <TouchableOpacity
              activeOpacity={0.85}
              style={[s.col, s.plateauCard]}
              onPress={() => user?.is_pro ? router.push('/(tabs)/progress') : router.push('/paywall')}
            >
              <View style={s.bigCardHeader}>
                <Text style={s.bigCardTitle}>Detector</Text>
                <View style={s.proBadge}>
                  <Text style={s.proBadgeText}>PRO</Text>
                </View>
              </View>
              <View style={s.plateauRingWrap}>
                <View style={s.plateauRing}>
                  <Ionicons name="locate" size={44} color="#FBBF24" />
                </View>
              </View>
              <Text style={s.plateauText}>
                {plateauCount && plateauCount > 0
                  ? `${plateauCount} exercício${plateauCount === 1 ? '' : 's'} podem estar estagnado${plateauCount === 1 ? '' : 's'}.`
                  : 'Nenhum platô detectado.'}
              </Text>
              <Text style={s.plateauLink}>Ver análise →</Text>
            </TouchableOpacity>
          </View>

          {/* WEEK SUMMARY */}
          <View style={s.bigCard}>
            <Text style={s.bigCardTitle}>Resumo da Semana</Text>
            <View style={s.summaryGrid}>
              <SummaryCard icon="barbell" value={String(wkWorkouts)} label="Treinos" />
              <SummaryCard icon="flame" value={wkKcal} label="kcal" />
              <SummaryCard icon="time" value={wkDur} label="Duração" />
              <SummaryCard icon="bar-chart" value={wkAdh} label="Adesão" />
            </View>
          </View>

          {/* Readiness Score (Pro feature) */}
          <ReadinessScoreCard />

          {/* AdMob banner (stub) — only for Free users, opens paywall */}
          <AdMobBanner />
        </ScrollView>
      </View>
    </SafeScreen>
  );
}

const s = StyleSheet.create({
  bgGlow: {
    position: 'absolute', top: 0, left: 0, right: 0, height: 600,
  },
  scrollContent: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 80 },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  brandLogoCircle: {
    width: 48, height: 48, borderRadius: 24, backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
  },
  brandLogoImg: { width: 32, height: 32 },
  brandText: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', letterSpacing: -0.5 },
  bellButton: {
    width: 48, height: 48, borderRadius: 16,
    borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A',
    alignItems: 'center', justifyContent: 'center',
  },
  bellDot: {
    position: 'absolute', top: 10, right: 10,
    width: 8, height: 8, borderRadius: 4,
    backgroundColor: '#22C7FF', borderWidth: 1.5, borderColor: '#0A0A0A',
  },

  // Greeting
  greetRow: {
    flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between',
    marginTop: 28, marginBottom: 28,
  },
  greeting: {
    color: '#FFFFFF', fontSize: 30, fontWeight: '900', letterSpacing: -0.8, lineHeight: 36,
  },
  wave: { fontSize: 26 },
  subGreeting: { color: '#A1A1AA', fontSize: 15, fontWeight: '500', marginTop: 8 },
  streakPill: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderRadius: 22, borderWidth: 1, borderColor: '#27272A',
    backgroundColor: '#0A0A0A',
    paddingHorizontal: 14, paddingVertical: 10,
  },
  streakIconBg: {
    width: 36, height: 36, borderRadius: 12, backgroundColor: '#2A0F0A',
    alignItems: 'center', justifyContent: 'center',
  },
  streakNum: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', lineHeight: 26 },
  streakLabel: { color: '#A1A1AA', fontSize: 12, fontWeight: '500' },

  // Stat cards 2x2
  statsGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16,
  },
  statCard: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 160,
    borderRadius: 22,
    borderWidth: 1, borderColor: '#1A1A1A',
    backgroundColor: '#050505',
    padding: 16,
    overflow: 'hidden',
    position: 'relative',
  },
  statGradient: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    opacity: 0.10,
  },
  statTitle: { color: '#A1A1AA', fontSize: 13, fontWeight: '600' },
  statValue: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', marginTop: 14, letterSpacing: -0.8 },
  statSubtitle: { color: '#D4D4D8', fontSize: 13, fontWeight: '500', marginTop: 4 },
  statFooter: { fontSize: 12, fontWeight: '600', marginTop: 16 },

  // Coach AI
  coachBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 18,
    borderRadius: 22,
    borderWidth: 1, borderColor: '#0E2A4A',
    marginBottom: 16,
  },
  coachLeft: { flex: 1, flexDirection: 'row', gap: 14, alignItems: 'center' },
  coachIconBox: {
    width: 60, height: 60, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
  },
  coachTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  coachTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', letterSpacing: -0.5 },
  coachBadge: {
    backgroundColor: 'rgba(34,199,255,0.20)',
    paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999,
  },
  coachBadgeText: { color: '#22D3EE', fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
  coachDesc: { color: '#D4D4D8', fontSize: 12, fontWeight: '500', marginTop: 6, lineHeight: 17 },

  // Two-col helpers
  twoCol: { flexDirection: 'row', gap: 14, marginBottom: 16 },
  col: { flex: 1 },
  bigCard: {
    backgroundColor: '#050505',
    borderRadius: 22,
    borderWidth: 1, borderColor: '#0F0F0F',
    padding: 18,
  },
  bigCardHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
  },
  bigCardTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', letterSpacing: -0.5 },
  linkText: { color: '#22D3EE', fontSize: 12, fontWeight: '600' },

  // Plan items
  workoutItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  workoutLeft: { flex: 1, flexDirection: 'row', gap: 12, alignItems: 'center' },
  workoutIcon: {
    width: 44, height: 44, borderRadius: 14, backgroundColor: '#18181B',
    alignItems: 'center', justifyContent: 'center',
  },
  workoutTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  workoutSubtitle: { color: '#71717A', fontSize: 12, fontWeight: '500', marginTop: 2 },

  // Nutrition ring
  nutRingWrap: { alignItems: 'center', marginTop: 18 },
  nutRingOuter: {
    width: 150, height: 150, borderRadius: 75,
    padding: 8,
    alignItems: 'center', justifyContent: 'center',
  },
  nutRingInner: {
    width: '100%', height: '100%', borderRadius: 999,
    backgroundColor: '#000', alignItems: 'center', justifyContent: 'center',
  },
  nutCal: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', letterSpacing: -0.5 },
  nutCalGoal: { color: '#71717A', fontSize: 12, fontWeight: '500', marginTop: 2 },
  macrosRow: { flexDirection: 'row', gap: 6, marginTop: 22 },
  macroLabel: { color: '#71717A', fontSize: 10, fontWeight: '600' },
  macroValue: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', marginTop: 4 },

  // Recovery
  muscleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  muscleName: { color: '#D4D4D8', fontSize: 14, fontWeight: '600' },
  readyTag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  readyDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#34D399' },
  readyText: { color: '#34D399', fontSize: 12, fontWeight: '600' },

  // Plateau Detector
  plateauCard: {
    backgroundColor: '#0a0903',
    borderRadius: 22,
    borderWidth: 1, borderColor: '#3D2F08',
    padding: 18,
  },
  proBadge: {
    backgroundColor: '#FBBF24', borderRadius: 8,
    paddingHorizontal: 10, paddingVertical: 3,
  },
  proBadgeText: { color: '#000', fontSize: 11, fontWeight: '900', letterSpacing: 0.3 },
  plateauRingWrap: { alignItems: 'center', marginTop: 24 },
  plateauRing: {
    width: 100, height: 100, borderRadius: 50,
    borderWidth: 9, borderColor: 'rgba(251,191,36,0.20)',
    alignItems: 'center', justifyContent: 'center',
  },
  plateauText: { color: '#D4D4D8', fontSize: 12, fontWeight: '500', marginTop: 18, lineHeight: 17 },
  plateauLink: { color: '#FBBF24', fontSize: 13, fontWeight: '700', marginTop: 12 },

  // Week summary
  summaryGrid: { flexDirection: 'row', gap: 10, marginTop: 18 },
  summaryCard: {
    flex: 1,
    backgroundColor: '#0A0A0A',
    borderRadius: 14, borderWidth: 1, borderColor: '#0F0F0F',
    padding: 12, alignItems: 'center',
  },
  summaryValue: { color: '#FFFFFF', fontSize: 17, fontWeight: '900', marginTop: 8 },
  summaryLabel: { color: '#71717A', fontSize: 10, fontWeight: '600', marginTop: 4 },
});
