/**
 * VythaLab — Dashboard (Início).
 *
 * Layout (top → bottom):
 *   1. Header: VythaLab brand + greeting + streak pill + bell
 *   2. 4 metric cards: Recovery, Sono, Passos, Freq. Cardíaca
 *   3. Coach AI banner
 *   4. Plano de Hoje  +  Nutrição Hoje (2-col)
 *   5. Recuperação Muscular  +  (Detector Plateau + Suplementos) (2-col)
 *   6. Resumo da Semana row + Adicionar quick CTA
 */
import {
  View, Text, StyleSheet, ScrollView, RefreshControl, TouchableOpacity,
  Modal, TextInput, Image, Alert,
} from 'react-native';
import SafeScreen from '../../components/SafeScreen';
import UpgradeBanner from '../../components/UpgradeBanner';
import ProBadge from '../../components/ProBadge';
import TodaysTraining from '../../components/TodaysTraining';
import PlateauAlert from '../../components/PlateauAlert';
import MetricCardsRow from '../../components/MetricCardsRow';
import ProgressRing from '../../components/ProgressRing';
import { DashboardSkeleton } from '../../components/Skeleton';
import { useToast } from '../../components/Toast';
import { haptic } from '../../lib/haptic';
import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'expo-router';
import { useAuth } from '../../context/AuthContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, LinearGradient as SvgGrad, Stop, Circle as SvgCircle } from 'react-native-svg';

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

interface Supplement {
  supplement_id: string;
  name: string;
  quantity: string;
  unit: string;
}

// Triple-arc nutrition ring (P / C / F segments wrapped in one ring)
function NutritionRing({
  size = 150,
  strokeWidth = 12,
  caloriesEaten,
  caloriesGoal,
  proteinPct,
  carbsPct,
  fatPct,
}: {
  size?: number;
  strokeWidth?: number;
  caloriesEaten: number;
  caloriesGoal: number;
  proteinPct: number; // 0..1
  carbsPct: number;
  fatPct: number;
}) {
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  // Use an overall progress = (P+C+F)/3 (so visual fills as you eat all macros)
  const overall = Math.min(1, (proteinPct + carbsPct + fatPct) / 3);
  // Each macro gets ~120deg of arc, weighted by its progress
  const arcSlice = c / 3;
  const segP = arcSlice * Math.min(1, proteinPct);
  const segC = arcSlice * Math.min(1, carbsPct);
  const segF = arcSlice * Math.min(1, fatPct);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Defs>
          <SvgGrad id="bg" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#27272A" />
            <Stop offset="1" stopColor="#18181B" />
          </SvgGrad>
        </Defs>
        {/* track */}
        <SvgCircle cx={size / 2} cy={size / 2} r={r} stroke="url(#bg)" strokeWidth={strokeWidth} fill="none" />
        {/* protein arc — green */}
        <SvgCircle
          cx={size / 2} cy={size / 2} r={r}
          stroke="#22E59A" strokeWidth={strokeWidth} fill="none"
          strokeDasharray={`${segP} ${c}`}
          strokeDashoffset={0}
          strokeLinecap="round"
        />
        {/* carbs arc — yellow */}
        <SvgCircle
          cx={size / 2} cy={size / 2} r={r}
          stroke="#FBBF24" strokeWidth={strokeWidth} fill="none"
          strokeDasharray={`${segC} ${c}`}
          strokeDashoffset={-arcSlice}
          strokeLinecap="round"
        />
        {/* fat arc — purple */}
        <SvgCircle
          cx={size / 2} cy={size / 2} r={r}
          stroke="#A78BFA" strokeWidth={strokeWidth} fill="none"
          strokeDasharray={`${segF} ${c}`}
          strokeDashoffset={-arcSlice * 2}
          strokeLinecap="round"
        />
      </Svg>
      <Text style={{ color: '#FFFFFF', fontSize: 26, fontWeight: '900' }}>
        {Math.round(caloriesEaten).toLocaleString('pt-BR')}
      </Text>
      <Text style={{ color: '#71717A', fontSize: 11, fontWeight: '600' }}>
        / {Math.round(caloriesGoal).toLocaleString('pt-BR')}
      </Text>
      <Text style={{ color: '#71717A', fontSize: 9, fontWeight: '700', letterSpacing: 1, marginTop: 1 }}>kcal</Text>
    </View>
  );
}

export default function DashboardScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddSupplement, setShowAddSupplement] = useState(false);
  const [supplements, setSupplements] = useState<Supplement[]>([]);
  const [takenSupplements, setTakenSupplements] = useState<string[]>([]);
  const [suppName, setSuppName] = useState('');
  const [suppQty, setSuppQty] = useState('');
  const [suppUnit, setSuppUnit] = useState('capsules');
  const [hasNotif, setHasNotif] = useState(false);
  const [muscleRecovery, setMuscleRecovery] = useState<{ name: string; ready_in_h: number; status: 'ready' | 'recovering' }[]>([]);
  const toast = useToast();
  const [initialLoading, setInitialLoading] = useState(true);

  const getToken = async () => await AsyncStorage.getItem('session_token');

  const fetchAll = async () => {
    try {
      const token = await getToken();
      const h = { Authorization: `Bearer ${token}` };
      const [dashRes, suppRes, suppTodayRes, recRes, notifRes] = await Promise.all([
        fetch(`${BACKEND_URL}/api/dashboard`, { headers: h }),
        fetch(`${BACKEND_URL}/api/supplements`, { headers: h }),
        fetch(`${BACKEND_URL}/api/supplements/today`, { headers: h }),
        fetch(`${BACKEND_URL}/api/recovery`, { headers: h }),
        fetch(`${BACKEND_URL}/api/notifications/unread-count`, { headers: h }),
      ]);
      if (dashRes.ok) setData(await dashRes.json());
      if (suppRes.ok) setSupplements(await suppRes.json());
      if (suppTodayRes.ok) {
        const st = await suppTodayRes.json();
        setTakenSupplements(st.taken || []);
      }
      if (recRes.ok) {
        const r = await recRes.json();
        setMuscleRecovery(r.muscles || r || []);
      }
      if (notifRes.ok) {
        const n = await notifRes.json();
        setHasNotif((n.unread || 0) > 0);
      }
    } catch (e) { console.log(e); }
    finally { setInitialLoading(false); }
  };

  useEffect(() => { fetchAll(); }, []);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  }, []);

  const toggleSupplement = async (suppId: string) => {
    const newTaken = takenSupplements.includes(suppId)
      ? takenSupplements.filter(id => id !== suppId)
      : [...takenSupplements, suppId];
    setTakenSupplements(newTaken);
    haptic.light();
    const token = await getToken();
    await fetch(`${BACKEND_URL}/api/supplements/today`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ taken: newTaken }),
    });
  };

  const addSupplement = async () => {
    if (!suppName.trim()) { Alert.alert('Erro', 'Adicione o nome'); return; }
    const token = await getToken();
    const res = await fetch(`${BACKEND_URL}/api/supplements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: suppName, quantity: suppQty || '1', unit: suppUnit }),
    });
    if (res.ok) {
      setShowAddSupplement(false);
      setSuppName(''); setSuppQty(''); setSuppUnit('capsules');
      fetchAll();
      toast.success('Suplemento adicionado 💊');
    }
  };

  if (initialLoading) {
    return (
      <SafeScreen>
        <DashboardSkeleton />
      </SafeScreen>
    );
  }

  // Nutrition pcts
  const goals = data?.nutrition_goals || { calories: 2100, protein: 160, carbs: 210, fat: 70 };
  const ate = {
    cal: data?.today_calories || 0,
    p: data?.today_protein || 0,
    c: data?.today_carbs || 0,
    f: data?.today_fat || 0,
  };
  const proteinPct = goals.protein > 0 ? ate.p / goals.protein : 0;
  const carbsPct = goals.carbs > 0 ? ate.c / goals.carbs : 0;
  const fatPct = goals.fat > 0 ? ate.f / goals.fat : 0;

  // Recovery score
  const recoveryPct =
    typeof data?.recovery_pct === 'number'
      ? Math.max(0, Math.min(1, data.recovery_pct))
      : 0.85;

  // Muscle recovery list — fall back to mock if backend hasn't returned yet
  const muscleList = muscleRecovery.length > 0 ? muscleRecovery : [
    { name: 'Peito',       ready_in_h: 0,   status: 'ready' as const },
    { name: 'Costas',      ready_in_h: -9,  status: 'ready' as const },
    { name: 'Ombros',      ready_in_h: -48, status: 'ready' as const },
    { name: 'Bíceps',      ready_in_h: -48, status: 'ready' as const },
    { name: 'Tríceps',     ready_in_h: -48, status: 'ready' as const },
    { name: 'Pernas',      ready_in_h: -24, status: 'ready' as const },
    { name: 'Panturrilhas', ready_in_h: -24, status: 'ready' as const },
  ];

  const fmtReady = (h: number) => {
    if (h <= 0) {
      const ago = Math.abs(h);
      if (ago === 0) return 'Pronto';
      if (ago < 24) return `Pronto há ${ago}h`;
      return `Pronto há ${Math.floor(ago / 24)}d`;
    }
    return h < 24 ? `Em ${h}h` : `Em ${Math.floor(h / 24)}d`;
  };

  return (
    <SafeScreen>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}
      >
        {/* ─── Header ───────────────────────────────────── */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <Image source={require('../../assets/images/icon.png')} style={styles.brandLogo} />
            <Text style={styles.brandText}>VythaLab</Text>
          </View>
          <TouchableOpacity
            testID="header-bell"
            style={styles.bellWrap}
            onPress={() => router.push('/notifications')}
          >
            <Ionicons name="notifications" size={22} color="#A1A1AA" />
            {hasNotif && <View style={styles.bellDot} />}
          </TouchableOpacity>
        </View>

        {/* Greeting + streak pill */}
        <View style={styles.greetRow}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={styles.greeting}>
                Olá, {user?.name?.split(' ')[0] || 'Atleta'}
              </Text>
              <Text style={styles.wave}>👋</Text>
              {user?.is_pro ? <ProBadge size="sm" /> : null}
            </View>
            <Text style={styles.subGreeting}>Foco hoje, evolução sempre.</Text>
          </View>
          <TouchableOpacity
            testID="streak-pill"
            style={styles.streakPill}
            onPress={() => router.push('/achievements')}
            activeOpacity={0.85}
          >
            <View style={styles.streakIconBg}>
              <Text style={{ fontSize: 16 }}>🔥</Text>
            </View>
            <View>
              <Text style={styles.streakNum}>{data?.streak || 0}</Text>
              <Text style={styles.streakLabel}>dias</Text>
            </View>
          </TouchableOpacity>
        </View>

        <UpgradeBanner />

        {/* ─── 4 metric cards ──────────────────────────── */}
        <MetricCardsRow recoveryPct={recoveryPct} />

        {/* ─── Coach AI banner ─────────────────────────── */}
        <TouchableOpacity
          testID="coach-cta"
          activeOpacity={0.85}
          onPress={() => router.push('/coach-chat')}
        >
          <LinearGradient
            colors={['#1A1A2E', '#162447', '#0F3460']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.coachBanner}
          >
            <View style={styles.coachIconRing}>
              <View style={styles.coachIconCore}>
                <Ionicons name="sparkles" size={20} color="#22C7FF" />
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={styles.coachTitle}>Coach AI</Text>
                <View style={styles.coachBadge}>
                  <Text style={styles.coachBadgeText}>Novo</Text>
                </View>
              </View>
              <Text style={styles.coachSub}>
                Pergunte sobre treinos, nutrição, recuperação e mais.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#71717A" />
          </LinearGradient>
        </TouchableOpacity>

        {/* ─── Plano de Hoje  +  Nutrição Hoje ───────── */}
        <View style={styles.twoCol}>
          <View style={[styles.col, styles.card, { padding: 14 }]}>
            <View style={styles.colHeader}>
              <Text style={styles.colTitle}>Plano de Hoje</Text>
              <TouchableOpacity onPress={() => router.push('/calendar')}>
                <Text style={styles.linkText}>Ver tudo ›</Text>
              </TouchableOpacity>
            </View>
            <TodaysTraining compact />
          </View>

          <View style={[styles.col, styles.card, { padding: 14, alignItems: 'center' }]}>
            <View style={[styles.colHeader, { width: '100%' }]}>
              <Text style={styles.colTitle}>Nutrição Hoje</Text>
            </View>
            <NutritionRing
              size={140}
              strokeWidth={12}
              caloriesEaten={ate.cal}
              caloriesGoal={goals.calories}
              proteinPct={proteinPct}
              carbsPct={carbsPct}
              fatPct={fatPct}
            />
            <View style={styles.macroLegend}>
              <View style={styles.macroItem}>
                <View style={[styles.macroDot, { backgroundColor: '#22E59A' }]} />
                <Text style={styles.macroLabel}>Proteína</Text>
                <Text style={styles.macroVal}>{Math.round(ate.p)} / {goals.protein}g</Text>
              </View>
              <View style={styles.macroItem}>
                <View style={[styles.macroDot, { backgroundColor: '#FBBF24' }]} />
                <Text style={styles.macroLabel}>Carbo</Text>
                <Text style={styles.macroVal}>{Math.round(ate.c)} / {goals.carbs}g</Text>
              </View>
              <View style={styles.macroItem}>
                <View style={[styles.macroDot, { backgroundColor: '#A78BFA' }]} />
                <Text style={styles.macroLabel}>Gordura</Text>
                <Text style={styles.macroVal}>{Math.round(ate.f)} / {goals.fat}g</Text>
              </View>
            </View>
            <TouchableOpacity
              testID="nutrition-details"
              onPress={() => router.push('/(tabs)/nutrition')}
              style={styles.detailLink}
            >
              <Text style={styles.linkText}>Ver detalhes ›</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ─── Recuperação Muscular  +  (Plateau + Suplementos) ─── */}
        <View style={styles.twoCol}>
          {/* Left: Recuperação Muscular */}
          <View style={[styles.col, styles.card, { padding: 14 }]}>
            <View style={styles.colHeader}>
              <Text style={styles.colTitle}>Recuperação Muscular</Text>
              <TouchableOpacity onPress={() => router.push('/(tabs)/progress')}>
                <Text style={styles.linkText}>Ver tudo ›</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.recoveryList}>
              {muscleList.slice(0, 7).map((m) => (
                <View key={m.name} style={styles.recoveryRow}>
                  <View style={styles.recoveryDot} />
                  <Text style={styles.recoveryMuscle}>{m.name}</Text>
                  <Text style={styles.recoveryStatus}>{fmtReady(m.ready_in_h)}</Text>
                </View>
              ))}
            </View>
          </View>

          {/* Right column: Plateau + Suplementos stacked */}
          <View style={[styles.col, { gap: 12 }]}>
            <View style={[styles.card, { padding: 14 }]}>
              <PlateauAlert compact />
            </View>

            <View style={[styles.card, { padding: 14 }]}>
              <View style={styles.colHeader}>
                <Text style={styles.colTitle}>Suplementos</Text>
                <TouchableOpacity onPress={() => router.push('/supplements')}>
                  <Text style={styles.linkText}>Ver tudo ›</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.suppCount}>
                {takenSupplements.length} tomada{takenSupplements.length === 1 ? '' : 's'} hoje
              </Text>
              <View style={styles.suppGrid}>
                {supplements.slice(0, 3).map((s) => {
                  const taken = takenSupplements.includes(s.supplement_id);
                  return (
                    <TouchableOpacity
                      key={s.supplement_id}
                      style={[styles.suppPill, taken && styles.suppPillActive]}
                      onPress={() => toggleSupplement(s.supplement_id)}
                      activeOpacity={0.85}
                    >
                      <Ionicons name="medical" size={16} color={taken ? '#22E59A' : '#71717A'} />
                    </TouchableOpacity>
                  );
                })}
                <TouchableOpacity style={styles.suppAdd} onPress={() => setShowAddSupplement(true)}>
                  <Ionicons name="add" size={16} color="#71717A" />
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>

        {/* ─── Resumo da Semana  +  Adicionar ─── */}
        <View style={styles.twoCol}>
          <View style={[styles.col, styles.card, { flexBasis: '66%', padding: 14 }]}>
            <Text style={[styles.colTitle, { marginBottom: 10 }]}>Resumo da Semana</Text>
            <View style={styles.weekRow}>
              <View style={styles.weekStat}>
                <Ionicons name="barbell" size={18} color="#22C7FF" />
                <Text style={styles.weekVal}>{data?.workouts_this_week || 0}</Text>
                <Text style={styles.weekLabel}>Treinos</Text>
              </View>
              <View style={styles.weekStat}>
                <Ionicons name="flame" size={18} color="#FB923C" />
                <Text style={styles.weekVal}>
                  {data?.weekly_calories_burned
                    ? data.weekly_calories_burned.toLocaleString('pt-BR')
                    : '—'}
                </Text>
                <Text style={styles.weekLabel}>kcal</Text>
              </View>
              <View style={styles.weekStat}>
                <Ionicons name="time" size={18} color="#22E59A" />
                <Text style={styles.weekVal}>
                  {data?.total_duration_week_min
                    ? `${Math.floor(data.total_duration_week_min / 60)}h ${data.total_duration_week_min % 60}m`
                    : '—'}
                </Text>
                <Text style={styles.weekLabel}>Duração</Text>
              </View>
              <View style={styles.weekStat}>
                <Ionicons name="trending-up" size={18} color="#22E59A" />
                <Text style={styles.weekVal}>{data?.adherence_week_pct ?? '—'}%</Text>
                <Text style={styles.weekLabel}>Adesão</Text>
              </View>
            </View>
          </View>

          <TouchableOpacity
            testID="quick-add"
            style={[styles.col, styles.card, { padding: 14, alignItems: 'center', justifyContent: 'center' }]}
            onPress={() => router.push('/profile-settings')}
            activeOpacity={0.85}
          >
            <Text style={[styles.colTitle, { marginBottom: 8 }]}>Adicionar</Text>
            <View style={styles.addCircle}>
              <Ionicons name="add" size={28} color="#22C7FF" />
            </View>
            <Text style={styles.addLabel}>Registro rápido</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Add Supplement Modal */}
      <Modal visible={showAddSupplement} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Novo Suplemento</Text>
            <TextInput
              style={styles.input}
              placeholder="Ex: Whey Protein"
              placeholderTextColor="#52525B"
              value={suppName}
              onChangeText={setSuppName}
            />
            <TextInput
              style={styles.input}
              placeholder="Quantidade (ex: 1, 2)"
              placeholderTextColor="#52525B"
              keyboardType="numeric"
              value={suppQty}
              onChangeText={setSuppQty}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancel} onPress={() => setShowAddSupplement(false)}>
                <Text style={styles.modalCancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalConfirm} onPress={addSupplement}>
                <Text style={styles.modalConfirmText}>Adicionar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#000000' },
  scrollContent: { padding: 16, paddingBottom: 80 },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandLogo: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
  },
  brandText: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', letterSpacing: -0.5 },
  bellWrap: { position: 'relative', padding: 6 },
  bellDot: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#22C7FF',
    borderWidth: 1.5,
    borderColor: '#000',
  },

  // Greeting
  greetRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  greeting: { color: '#FFFFFF', fontSize: 26, fontWeight: '900', letterSpacing: -0.6 },
  wave: { fontSize: 22 },
  subGreeting: { color: '#A1A1AA', fontSize: 13, fontWeight: '500', marginTop: 2 },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#0A0A0A',
    borderColor: '#1A1A1A',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  streakIconBg: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#2A1505',
    alignItems: 'center',
    justifyContent: 'center',
  },
  streakNum: { color: '#FFFFFF', fontSize: 18, fontWeight: '900', lineHeight: 20 },
  streakLabel: { color: '#71717A', fontSize: 9, fontWeight: '600' },

  // Cards generic
  card: {
    backgroundColor: '#0A0A0A',
    borderColor: '#1A1A1A',
    borderWidth: 1,
    borderRadius: 14,
  },

  // Coach AI banner
  coachBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#22C7FF55',
  },
  coachIconRing: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: '#22C7FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coachIconCore: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#0A1928',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coachTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  coachBadge: {
    backgroundColor: '#22C7FF22',
    borderColor: '#22C7FF',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 1,
  },
  coachBadgeText: { color: '#22C7FF', fontSize: 10, fontWeight: '900' },
  coachSub: { color: '#A1A1AA', fontSize: 12, fontWeight: '500', marginTop: 4, lineHeight: 16 },

  // Two-col layouts
  twoCol: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  col: { flex: 1 },
  colHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  colTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  linkText: { color: '#22C7FF', fontSize: 11, fontWeight: '700' },

  // Macros
  macroLegend: { width: '100%', marginTop: 10, gap: 4 },
  macroItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  macroDot: { width: 8, height: 8, borderRadius: 4 },
  macroLabel: { color: '#A1A1AA', fontSize: 11, fontWeight: '600', flex: 1 },
  macroVal: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  detailLink: {
    marginTop: 10,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1A1A1A',
  },

  // Recovery muscles
  recoveryList: { gap: 8 },
  recoveryRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  recoveryDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#22E59A' },
  recoveryMuscle: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', width: 90 },
  recoveryStatus: { color: '#A1A1AA', fontSize: 11, fontWeight: '500', flex: 1 },

  // Supplements
  suppCount: { color: '#A1A1AA', fontSize: 11, fontWeight: '500', marginBottom: 10 },
  suppGrid: { flexDirection: 'row', gap: 6 },
  suppPill: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#121212',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#1A1A1A',
  },
  suppPillActive: { borderColor: '#22E59A', backgroundColor: '#0A2014' },
  suppAdd: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#3F3F46',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Week summary
  weekRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 10 },
  weekStat: { flexBasis: '48%', flexDirection: 'row', alignItems: 'center', gap: 6 },
  weekVal: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  weekLabel: { color: '#71717A', fontSize: 11, fontWeight: '600' },
  addCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: '#22C7FF',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0A1928',
    marginBottom: 10,
  },
  addLabel: { color: '#22C7FF', fontSize: 11, fontWeight: '700', textAlign: 'center' },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: '#0A0A0A', borderRadius: 14, padding: 24, borderWidth: 1, borderColor: '#27272A' },
  modalTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', marginBottom: 12 },
  input: {
    backgroundColor: '#121212',
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#27272A',
    marginBottom: 8,
  },
  modalActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  modalCancel: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center', backgroundColor: '#27272A' },
  modalCancelText: { color: '#FFFFFF', fontWeight: '700' },
  modalConfirm: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center', backgroundColor: '#22C7FF' },
  modalConfirmText: { color: '#000000', fontWeight: '900' },
});
