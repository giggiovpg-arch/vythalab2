/**
 * VythaLab — Treinos (tab page) — premium card visual.
 *
 * - Header com Search + Filter (FAB de criação flutuante).
 * - Tabs: Meus Treinos (real /api/workouts) e Modelos (→ /templates).
 * - Cards com gradiente verde/azul alternando, contagem de exercícios,
 *   preview de 3 exercícios + "+N mais", botão Iniciar e menu "...".
 * - Histórico real via /api/workout-sessions.
 * - FAB flutuante para criar Novo Treino (→ /novo-treino).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  RefreshControl,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SafeScreen from '../../components/SafeScreen';
import { ListSkeleton } from '../../components/Skeleton';
import { haptic } from '../../lib/haptic';
import { handleProGate } from '../../lib/proGate';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

const COLORS = {
  bg: '#050505',
  card: '#0B0B0B',
  cardAlt: '#0A0A0A',
  border: 'rgba(255,255,255,0.08)',
  text: '#FFFFFF',
  subtext: '#8A8A95',
  green: '#00F5B0',
  greenBtn: '#00C896',
  greenDark: '#003B2A',
  blue: '#1B7CFF',
  blueBtn: '#157CFF',
  blueDark: '#071D4F',
};

interface Exercise {
  exercise_id: string;
  name: string;
  sets: number;
  reps: number;
  weight: number;
  rest_seconds: number;
}

interface Workout {
  workout_id: string;
  name: string;
  exercises: Exercise[];
  created_at: string;
  level?: string;
}

interface Session {
  session_id: string;
  workout_name: string;
  date: string;
  created_at: string;
  total_volume: number;
  duration_minutes: number;
}

const formatDate = (iso: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  const months = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  return `${d.getDate()} ${months[d.getMonth()]}`;
};

// Decide green vs blue palette per index
const getPalette = (idx: number, exercisesCount: number) => {
  // 5x5 / strength-y workouts (≤5 exercises) → blue, else green
  if (exercisesCount <= 5) {
    return {
      tagBg: 'rgba(27,124,255,0.14)',
      borderColor: 'rgba(27,124,255,0.35)',
      accent: COLORS.blue,
      gradient: [COLORS.blue, COLORS.blueDark] as [string, string],
      btnColor: COLORS.blueBtn,
      level: 'FORÇA',
      icon: 'pulse' as keyof typeof import('@expo/vector-icons').Ionicons.glyphMap,
    };
  }
  return {
    tagBg: 'rgba(0,245,176,0.12)',
    borderColor: 'rgba(0,245,176,0.45)',
    accent: COLORS.green,
    gradient: [COLORS.green, COLORS.greenDark] as [string, string],
    btnColor: COLORS.greenBtn,
    level: 'INTERMEDIÁRIO',
    icon: 'barbell' as keyof typeof import('@expo/vector-icons').Ionicons.glyphMap,
  };
};

export default function WorkoutsScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<'meus' | 'modelos'>('meus');
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTxt, setSearchTxt] = useState('');

  const fetchWorkouts = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const [wkRes, sessRes] = await Promise.all([
        fetch(`${BACKEND_URL}/api/workouts`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${BACKEND_URL}/api/workout-sessions?limit=30`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (wkRes.ok) setWorkouts(await wkRes.json());
      if (sessRes.ok) setSessions(await sessRes.json());
    } catch (e) {
      console.log('workouts fetch err', e);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchWorkouts();
  }, []);

  // Refresh on focus (e.g. after returning from /novo-treino)
  useFocusEffect(
    useCallback(() => {
      fetchWorkouts();
    }, []),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchWorkouts();
    setRefreshing(false);
  }, []);

  const deleteWorkout = async (id: string, name: string) => {
    Alert.alert('Excluir treino?', `${name} será removido permanentemente.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: async () => {
          try {
            const token = await AsyncStorage.getItem('session_token');
            await fetch(`${BACKEND_URL}/api/workouts/${id}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${token}` },
            });
            fetchWorkouts();
          } catch {}
        },
      },
    ]);
  };

  const openMore = (w: Workout) => {
    haptic.light();
    Alert.alert(w.name, undefined, [
      {
        text: 'Iniciar Treino',
        onPress: () =>
          router.push({
            pathname: '/workout-execution',
            params: { workout: JSON.stringify(w) },
          }),
      },
      {
        text: 'Editar',
        onPress: () => router.push({ pathname: '/novo-treino', params: { id: w.workout_id } }),
      },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: () => deleteWorkout(w.workout_id, w.name),
      },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  };

  const generateAI = async () => {
    haptic.light();
    Alert.alert('Gerar com IA', 'Gerar um novo treino com IA agora?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Gerar',
        onPress: async () => {
          try {
            const token = await AsyncStorage.getItem('session_token');
            const r = await fetch(`${BACKEND_URL}/api/ai/generate-workout`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({
                goal: 'hypertrophy',
                focus: 'full_body',
                equipment: ['dumbbells', 'barbell', 'machines'],
                duration_minutes: 45,
                experience_level: 'intermediate',
              }),
            });
            if (r.ok) {
              const data = await r.json();
              const exs = (data.exercises || []).map((ex: any, i: number) => ({
                exercise_id: `ai_${Date.now()}_${i}`,
                name: ex.name,
                sets: ex.sets || 3,
                reps: ex.reps || 12,
                weight: ex.weight || 0,
                rest_seconds: ex.rest_seconds || 60,
              }));
              const saveRes = await fetch(`${BACKEND_URL}/api/workouts`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ name: data.name || 'Treino IA', exercises: exs }),
              });
              if (saveRes.ok) fetchWorkouts();
            } else if (await handleProGate(r, router)) {
              // pro-gated
            } else {
              Alert.alert('Erro', 'Falha ao gerar treino com IA');
            }
          } catch {
            Alert.alert('Erro', 'Falha de conexão');
          }
        },
      },
    ]);
  };

  // Filter workouts by search
  const visibleWorkouts = useMemo(() => {
    if (!searchTxt.trim()) return workouts;
    const q = searchTxt.toLowerCase();
    return workouts.filter(
      (w) =>
        w.name.toLowerCase().includes(q) ||
        w.exercises.some((e) => e.name.toLowerCase().includes(q)),
    );
  }, [workouts, searchTxt]);

  return (
    <SafeScreen>
      <StatusBar barStyle="light-content" />
      <ScrollView
        style={{ flex: 1, backgroundColor: COLORS.bg }}
        contentContainerStyle={{ paddingBottom: 120 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.green}
          />
        }
      >
        {/* HEADER */}
        <View style={s.header}>
          <Text style={s.headerTitle}>Treinos</Text>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity
              style={s.headerBtn}
              onPress={() => {
                haptic.light();
                setSearchOpen((v) => !v);
                if (searchOpen) setSearchTxt('');
              }}
              testID="wk-search-btn"
            >
              <Ionicons
                name={searchOpen ? 'close' : 'search'}
                color="#FFF"
                size={24}
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={s.headerBtn}
              onPress={() =>
                Alert.alert('Opções', undefined, [
                  { text: 'Gerar Treino com IA', onPress: generateAI },
                  { text: 'Modelos prontos', onPress: () => router.push('/templates') },
                  { text: 'Atualizar', onPress: fetchWorkouts },
                  { text: 'Cancelar', style: 'cancel' },
                ])
              }
              testID="wk-filter-btn"
            >
              <Ionicons name="options" color="#FFF" size={24} />
            </TouchableOpacity>
          </View>
        </View>

        {/* SEARCH INPUT (collapsible) */}
        {searchOpen && (
          <View style={s.searchInputWrap}>
            <Ionicons name="search" color={COLORS.subtext} size={20} />
            <TextInput
              value={searchTxt}
              onChangeText={setSearchTxt}
              placeholder="Buscar treino ou exercício..."
              placeholderTextColor={COLORS.subtext}
              style={s.searchInput}
              autoFocus
            />
          </View>
        )}

        {/* TABS */}
        <View style={s.tabsWrap}>
          <TouchableOpacity
            onPress={() => setTab('meus')}
            style={[s.tab, tab === 'meus' && s.tabActive]}
            testID="wk-tab-meus"
          >
            <Text style={[s.tabText, tab === 'meus' && s.tabTextActive]}>Meus Treinos</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => {
              haptic.light();
              router.push('/templates');
            }}
            style={s.tab}
            testID="wk-tab-modelos"
          >
            <Text style={s.tabText}>Modelos</Text>
          </TouchableOpacity>
        </View>

        {/* PERFORMANCE TOOLS (entry points for moved-from-Perfil features) */}
        <View style={s.toolsCard}>
          <View style={s.toolsHeader}>
            <View style={s.toolsTitleRow}>
              <Ionicons name="construct" size={14} color={COLORS.green} />
              <Text style={s.toolsTitle}>Performance Tools</Text>
            </View>
          </View>
          <View style={s.toolsGrid}>
            <TouchableOpacity
              style={s.toolBtn}
              activeOpacity={0.8}
              onPress={() => { haptic.light(); router.push('/coach-chat'); }}
              testID="wk-tool-coach"
            >
              <View style={[s.toolIcon, { backgroundColor: 'rgba(167,139,250,0.18)', borderColor: 'rgba(167,139,250,0.40)' }]}>
                <Ionicons name="sparkles" size={16} color="#A78BFA" />
              </View>
              <Text style={s.toolLbl}>Coach AI</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.toolBtn}
              activeOpacity={0.8}
              onPress={() => { haptic.light(); router.push('/records'); }}
              testID="wk-tool-records"
            >
              <View style={[s.toolIcon, { backgroundColor: 'rgba(251,191,36,0.18)', borderColor: 'rgba(251,191,36,0.40)' }]}>
                <Ionicons name="trophy" size={16} color="#FBBF24" />
              </View>
              <Text style={s.toolLbl}>Recordes</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.toolBtn}
              activeOpacity={0.8}
              onPress={() => { haptic.light(); router.push('/weekly-goals'); }}
              testID="wk-tool-goals"
            >
              <View style={[s.toolIcon, { backgroundColor: 'rgba(0,229,255,0.18)', borderColor: 'rgba(0,229,255,0.40)' }]}>
                <Ionicons name="flag" size={16} color="#00E5FF" />
              </View>
              <Text style={s.toolLbl}>Metas</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.toolBtn}
              activeOpacity={0.8}
              onPress={() => { haptic.light(); router.push('/exercise-history'); }}
              testID="wk-tool-history"
            >
              <View style={[s.toolIcon, { backgroundColor: 'rgba(0,245,176,0.18)', borderColor: 'rgba(0,245,176,0.40)' }]}>
                <Ionicons name="time" size={16} color={COLORS.green} />
              </View>
              <Text style={s.toolLbl}>Histórico</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* WORKOUTS */}
        <View style={{ paddingHorizontal: 18, marginTop: 18, gap: 18 }}>
          {loading ? (
            <ListSkeleton rows={2} height={260} />
          ) : visibleWorkouts.length === 0 ? (
            <View style={s.empty}>
              <Ionicons name="barbell-outline" size={48} color="#27272A" />
              <Text style={s.emptyTitle}>
                {searchTxt ? 'Nenhum resultado' : 'Nenhum treino criado'}
              </Text>
              <Text style={s.emptySub}>
                {searchTxt
                  ? 'Tente outro termo'
                  : 'Toque no + para criar seu primeiro treino'}
              </Text>
            </View>
          ) : (
            visibleWorkouts.map((w, idx) => {
              const palette = getPalette(idx, w.exercises.length);
              const previewList = w.exercises.slice(0, 3);
              const more = Math.max(0, w.exercises.length - 3);
              return (
                <View key={w.workout_id} style={[s.card, { borderColor: palette.borderColor }]}>
                  {/* Decorative gradient corner glow */}
                  <LinearGradient
                    colors={[palette.gradient[0] + '15', '#000000']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />

                  <View style={{ padding: 18 }}>
                    {/* Tag */}
                    <View style={[s.tag, { backgroundColor: palette.tagBg }]}>
                      <Text style={[s.tagText, { color: palette.accent }]}>{palette.level}</Text>
                    </View>

                    {/* Title */}
                    <Text style={s.cardTitle}>{w.name}</Text>

                    {/* Exercise count */}
                    <View style={s.exCountRow}>
                      <Ionicons name={palette.icon} color={palette.accent} size={16} />
                      <Text style={s.exCountText}>{w.exercises.length} EXERCÍCIOS</Text>
                    </View>

                    {/* List preview */}
                    <View style={{ gap: 8 }}>
                      {previewList.map((ex, i) => (
                        <View key={i} style={s.exRow}>
                          <View style={[s.dot, { backgroundColor: palette.accent }]} />
                          <Text style={s.exText}>
                            {ex.name} — {ex.sets}x{ex.reps}
                          </Text>
                        </View>
                      ))}
                      {more > 0 && (
                        <Text style={s.moreText}>+{more} mais exercícios</Text>
                      )}
                    </View>

                    {/* Action row */}
                    <View style={s.actionRow}>
                      <TouchableOpacity
                        style={[s.startBtn, { backgroundColor: palette.btnColor }]}
                        onPress={() => {
                          haptic.medium();
                          router.push({
                            pathname: '/workout-execution',
                            params: { workout: JSON.stringify(w) },
                          });
                        }}
                        testID={`wk-start-${w.workout_id}`}
                        activeOpacity={0.85}
                      >
                        <Ionicons name="play" color="#FFF" size={20} />
                        <Text style={s.startBtnText}>Iniciar Treino</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={s.moreBtn}
                        onPress={() => openMore(w)}
                        testID={`wk-more-${w.workout_id}`}
                        activeOpacity={0.85}
                      >
                        <Ionicons name="ellipsis-horizontal" color="#FFF" size={26} />
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </View>

        {/* HISTORY */}
        {sessions.length > 0 && (
          <>
            <View style={s.historyHeader}>
              <Text style={s.historyTitle}>Histórico</Text>
              <Text style={s.historyCount}>
                {sessions.length} {sessions.length === 1 ? 'treino' : 'treinos'}
              </Text>
            </View>

            <View style={s.historyCard}>
              {sessions.slice(0, 6).map((sess, idx) => {
                const palette = getPalette(idx, sess.workout_name.toLowerCase().includes('5x5') ? 3 : 9);
                return (
                  <TouchableOpacity
                    key={sess.session_id}
                    style={[
                      s.histItem,
                      idx !== sessions.slice(0, 6).length - 1 && {
                        borderBottomWidth: 1,
                        borderBottomColor: COLORS.border,
                      },
                    ]}
                    activeOpacity={0.7}
                    onPress={() =>
                      router.push({ pathname: '/exercise-history', params: { sid: sess.session_id } })
                    }
                  >
                    <View style={[s.histIcon, { backgroundColor: palette.tagBg }]}>
                      <Ionicons name={palette.icon} color={palette.accent} size={24} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.histName} numberOfLines={2}>
                        {sess.workout_name}
                      </Text>
                      <Text style={s.histMeta}>
                        {formatDate(sess.created_at)} · {Math.round(sess.total_volume)}kg ·{' '}
                        {sess.duration_minutes}min
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" color="#7A7A85" size={22} />
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        )}
      </ScrollView>

      {/* FAB - Novo Treino */}
      <TouchableOpacity
        style={s.fab}
        onPress={() => {
          haptic.medium();
          router.push('/novo-treino');
        }}
        testID="wk-fab-create"
        activeOpacity={0.9}
      >
        <LinearGradient
          colors={[COLORS.green, '#0EA5E9']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={s.fabInner}
        >
          <Ionicons name="add" color="#000" size={32} />
        </LinearGradient>
      </TouchableOpacity>
    </SafeScreen>
  );
}

const s = StyleSheet.create({
  // HEADER
  header: {
    paddingHorizontal: 18,
    paddingTop: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: { color: COLORS.text, fontSize: 30, fontWeight: '900', letterSpacing: -0.5 },
  headerBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // SEARCH
  searchInputWrap: {
    marginHorizontal: 18,
    marginTop: 14,
    paddingHorizontal: 14,
    height: 48,
    backgroundColor: COLORS.cardAlt,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchInput: { flex: 1, color: COLORS.text, fontSize: 14 },

  // TOOLS CARD (Performance entry points)
  toolsCard: {
    marginHorizontal: 18,
    marginTop: 16,
    padding: 14,
    backgroundColor: 'rgba(11,11,11,0.85)',
    borderWidth: 1,
    borderColor: 'rgba(0,245,176,0.15)',
    borderRadius: 18,
  },
  toolsHeader: { marginBottom: 12 },
  toolsTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  toolsTitle: { color: COLORS.text, fontSize: 11, fontWeight: '800', letterSpacing: 1.3 },
  toolsGrid: { flexDirection: 'row', gap: 8 },
  toolBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  toolIcon: {
    width: 32, height: 32, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, marginBottom: 6,
  },
  toolLbl: { color: COLORS.text, fontSize: 10, fontWeight: '700', letterSpacing: 0.2 },

  // TABS
  tabsWrap: {
    marginTop: 18,
    marginHorizontal: 18,
    backgroundColor: COLORS.cardAlt,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 5,
    flexDirection: 'row',
  },
  tab: {
    flex: 1,
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabActive: {
    backgroundColor: 'rgba(0,245,176,0.08)',
    borderWidth: 1.5,
    borderColor: COLORS.green,
  },
  tabText: { color: COLORS.subtext, fontWeight: '700', fontSize: 14 },
  tabTextActive: { color: COLORS.text },

  // EMPTY
  empty: {
    alignItems: 'center',
    paddingVertical: 50,
    gap: 10,
  },
  emptyTitle: { color: COLORS.text, fontWeight: '800', fontSize: 17, marginTop: 8 },
  emptySub: { color: COLORS.subtext, fontSize: 13, textAlign: 'center' },

  // CARD
  card: {
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: '#050505',
    borderWidth: 1,
  },
  tag: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 12,
    marginBottom: 16,
  },
  tagText: { fontWeight: '900', fontSize: 12, letterSpacing: 0.5 },
  cardTitle: {
    color: COLORS.text,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  exCountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 14,
    gap: 8,
  },
  exCountText: { color: COLORS.subtext, fontSize: 13, fontWeight: '700', letterSpacing: 0.4 },
  exRow: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3, marginRight: 12 },
  exText: { color: '#B5B5C3', fontSize: 14, lineHeight: 22, flex: 1 },
  moreText: { color: '#B5B5C3', fontSize: 13, marginTop: 6, fontStyle: 'italic' },

  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 22,
    gap: 12,
  },
  startBtn: {
    flex: 1,
    height: 58,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  startBtnText: { color: '#FFF', fontWeight: '900', fontSize: 16, letterSpacing: -0.3 },
  moreBtn: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: '#0D0D0D',
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // HISTORY
  historyHeader: {
    marginTop: 32,
    paddingHorizontal: 18,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  historyTitle: { color: COLORS.text, fontSize: 19, fontWeight: '900' },
  historyCount: { color: COLORS.subtext, fontSize: 13 },

  historyCard: {
    marginTop: 14,
    marginHorizontal: 18,
    backgroundColor: COLORS.cardAlt,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  histItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
  },
  histIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  histName: { color: COLORS.text, fontSize: 14, fontWeight: '700', lineHeight: 20 },
  histMeta: { color: COLORS.subtext, marginTop: 4, fontSize: 12 },

  // FAB
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 18,
    width: 64,
    height: 64,
    borderRadius: 32,
    shadowColor: COLORS.green,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.5,
    shadowRadius: 14,
    elevation: 14,
  },
  fabInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
