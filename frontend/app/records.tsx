import { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator,
  RefreshControl, FlatList,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SafeScreen from '../components/SafeScreen';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface PR {
  exercise_name: string;
  weight?: number;
  weight_reps?: number;
  weight_date?: string;
  e1rm?: number;
  e1rm_date?: string;
  date?: string;
}

interface RecentPR {
  exercise_name: string;
  type: 'weight' | 'e1rm';
  new_value: number;
  previous_value: number;
  reps: number;
  session_id?: string;
  workout_name?: string;
  created_at?: string;
}

const formatDate = (iso?: string): string => {
  if (!iso) return '—';
  // accept "YYYY-MM-DD" or full ISO
  const d = new Date(iso.length <= 10 ? iso + 'T00:00:00' : iso);
  if (isNaN(d.getTime())) return iso;
  const today = new Date();
  const isToday = d.toDateString() === today.toDateString();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const isYesterday = d.toDateString() === yesterday.toDateString();
  if (isToday) return 'Hoje';
  if (isYesterday) return 'Ontem';
  const months = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const sameYear = d.getFullYear() === today.getFullYear();
  return sameYear
    ? `${d.getDate()} ${months[d.getMonth()]}.`
    : `${d.getDate()} ${months[d.getMonth()]}. ${d.getFullYear()}`;
};

type Tab = 'all' | 'recent';

export default function RecordsScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('all');
  const [allPRs, setAllPRs] = useState<PR[]>([]);
  const [recent, setRecent] = useState<RecentPR[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const [r1, r2] = await Promise.all([
        fetch(`${BACKEND_URL}/api/prs`, { headers }),
        fetch(`${BACKEND_URL}/api/prs/recent?days=90`, { headers }),
      ]);
      if (r1.ok) setAllPRs(await r1.json());
      if (r2.ok) setRecent(await r2.json());
    } catch (e) {
      console.log('records err', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const renderHeader = () => {
    const totalPRs = allPRs.length;
    const recentCount = recent.length;
    return (
      <>
        {/* Hero stats */}
        <View style={styles.heroRow}>
          <View style={[styles.heroCard, { backgroundColor: '#FFD400' }]}>
            <Text style={styles.heroValueDark}>{totalPRs}</Text>
            <Text style={styles.heroLabelDark}>RECORDES</Text>
          </View>
          <View style={styles.heroCard}>
            <Text style={styles.heroValue}>{recentCount}</Text>
            <Text style={styles.heroLabel}>NOS ÚLTIMOS 90 DIAS</Text>
          </View>
        </View>

        {/* Tabs */}
        <View style={styles.tabRow}>
          <TouchableOpacity
            testID="records-tab-all"
            style={[styles.tabBtn, tab === 'all' && styles.tabBtnActive]}
            onPress={() => setTab('all')}
          >
            <Text style={[styles.tabText, tab === 'all' && styles.tabTextActive]}>Todos os PRs</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="records-tab-recent"
            style={[styles.tabBtn, tab === 'recent' && styles.tabBtnActive]}
            onPress={() => setTab('recent')}
          >
            <Text style={[styles.tabText, tab === 'recent' && styles.tabTextActive]}>
              Recentes {recentCount > 0 ? `(${recentCount})` : ''}
            </Text>
          </TouchableOpacity>
        </View>
      </>
    );
  };

  const renderEmpty = () => (
    <View style={styles.emptyCard}>
      <Text style={styles.emptyEmoji}>🏋️</Text>
      <Text style={styles.emptyTitle}>
        {tab === 'all' ? 'Nenhum PR ainda' : 'Nenhum PR recente'}
      </Text>
      <Text style={styles.emptySub}>
        {tab === 'all'
          ? 'Comece a treinar para registrar seus primeiros recordes pessoais.'
          : 'Bata novos recordes para ver eles aqui.'}
      </Text>
      <TouchableOpacity onPress={() => router.push('/(tabs)/workouts')} style={styles.ctaBtn}>
        <Ionicons name="barbell" size={14} color="#000" />
        <Text style={styles.ctaBtnText}>Treinar agora</Text>
      </TouchableOpacity>
    </View>
  );

  if (loading) {
    return (
      <SafeScreen includeBottom>
        <Header onBack={() => router.back()} />
        <View style={styles.center}><ActivityIndicator color="#FFD400" /></View>
      </SafeScreen>
    );
  }

  // Render content
  if (tab === 'all') {
    return (
      <SafeScreen includeBottom>
        <Header onBack={() => router.back()} />
        <FlatList
          data={allPRs}
          keyExtractor={(item, i) => `${item.exercise_name}-${i}`}
          ListHeaderComponent={renderHeader}
          ListEmptyComponent={allPRs.length === 0 ? renderEmpty : null}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFD400" />}
          renderItem={({ item }) => (
            <View style={styles.prCard} testID={`pr-${item.exercise_name}`}>
              <View style={styles.medalBox}>
                <Ionicons name="trophy" size={18} color="#FFD400" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.prExerciseName} numberOfLines={1}>{item.exercise_name}</Text>
                {item.weight ? (
                  <View style={styles.metricsRow}>
                    <View style={styles.metricChip}>
                      <Text style={styles.metricChipLabel}>PESO</Text>
                      <Text style={styles.metricChipValue}>
                        {item.weight}kg{item.weight_reps ? ` × ${item.weight_reps}` : ''}
                      </Text>
                      <Text style={styles.metricChipDate}>{formatDate(item.weight_date)}</Text>
                    </View>
                    {item.e1rm ? (
                      <View style={styles.metricChip}>
                        <Text style={styles.metricChipLabel}>1RM</Text>
                        <Text style={styles.metricChipValue}>{item.e1rm.toFixed(1)}kg</Text>
                        <Text style={styles.metricChipDate}>{formatDate(item.e1rm_date)}</Text>
                      </View>
                    ) : null}
                  </View>
                ) : (
                  <Text style={styles.prMeta}>{formatDate(item.date)}</Text>
                )}
              </View>
            </View>
          )}
        />
      </SafeScreen>
    );
  }

  // Recent tab
  return (
    <SafeScreen includeBottom>
      <Header onBack={() => router.back()} />
      <FlatList
        data={recent}
        keyExtractor={(item, i) => `${item.exercise_name}-${item.created_at}-${i}`}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={recent.length === 0 ? renderEmpty : null}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFD400" />}
        renderItem={({ item }) => {
          const diff = item.new_value - item.previous_value;
          return (
            <View style={styles.recentCard} testID={`recent-pr-${item.exercise_name}`}>
              <View style={styles.recentLeft}>
                <Text style={styles.recentDate}>{formatDate(item.created_at)}</Text>
                <View style={styles.recentTypeRow}>
                  <Ionicons
                    name={item.type === 'weight' ? 'barbell' : 'rocket'}
                    size={11}
                    color="#FFD400"
                  />
                  <Text style={styles.recentTypeText}>
                    {item.type === 'weight' ? 'Peso' : '1RM'}
                  </Text>
                </View>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.recentExName} numberOfLines={1}>{item.exercise_name}</Text>
                <Text style={styles.recentDetail}>
                  {item.type === 'weight'
                    ? `${item.new_value}kg × ${item.reps} reps`
                    : `${item.new_value.toFixed(1)}kg estimado`}
                </Text>
              </View>
              <View style={styles.deltaPill}>
                <Text style={styles.deltaText}>
                  {item.previous_value > 0 ? `+${diff.toFixed(diff % 1 === 0 ? 0 : 1)}` : 'NEW'}
                </Text>
              </View>
            </View>
          );
        }}
      />
    </SafeScreen>
  );
}

function Header({ onBack }: { onBack: () => void }) {
  return (
    <View style={styles.header}>
      <TouchableOpacity onPress={onBack} testID="records-back">
        <Ionicons name="chevron-back" size={24} color="#FFF" />
      </TouchableOpacity>
      <View style={styles.headerTitleRow}>
        <Ionicons name="trophy" size={16} color="#FFD400" />
        <Text style={styles.headerTitle}>Meus Recordes</Text>
      </View>
      <View style={{ width: 24 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#27272A',
  },
  headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerTitle: { color: '#FFF', fontSize: 16, fontWeight: '800' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { padding: 16, paddingBottom: 40 },

  // Hero
  heroRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  heroCard: {
    flex: 1,
    paddingVertical: 18,
    borderRadius: 14,
    backgroundColor: '#0A0A0A',
    borderWidth: 1,
    borderColor: '#27272A',
    alignItems: 'center',
  },
  heroValue: { color: '#FFF', fontSize: 28, fontWeight: '900', letterSpacing: -0.5 },
  heroLabel: {
    color: '#71717A',
    fontSize: 9,
    fontWeight: '900',
    marginTop: 4,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  heroValueDark: { color: '#000', fontSize: 28, fontWeight: '900', letterSpacing: -0.5 },
  heroLabelDark: {
    color: '#000',
    fontSize: 9,
    fontWeight: '900',
    marginTop: 4,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    opacity: 0.7,
  },

  // Tabs
  tabRow: { flexDirection: 'row', gap: 6, marginBottom: 14 },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 10,
    backgroundColor: '#0A0A0A',
    borderWidth: 1,
    borderColor: '#27272A',
  },
  tabBtnActive: { backgroundColor: '#FFF', borderColor: '#FFF' },
  tabText: { color: '#A1A1AA', fontSize: 12, fontWeight: '800' },
  tabTextActive: { color: '#000' },

  // PR cards (all-time)
  prCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#0A0A0A',
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  medalBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#332B05',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FFD40050',
  },
  prExerciseName: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  prMeta: { color: '#71717A', fontSize: 11, marginTop: 2 },
  metricsRow: { flexDirection: 'row', gap: 6, marginTop: 6 },
  metricChip: {
    backgroundColor: '#121214',
    borderRadius: 8,
    padding: 6,
    borderWidth: 1,
    borderColor: '#27272A',
    minWidth: 80,
  },
  metricChipLabel: {
    color: '#71717A',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  metricChipValue: { color: '#FFF', fontSize: 13, fontWeight: '900', marginTop: 2 },
  metricChipDate: { color: '#52525B', fontSize: 9, marginTop: 1 },

  // Recent cards
  recentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#0A0A0A',
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#27272A',
  },
  recentLeft: { width: 70, alignItems: 'center' },
  recentDate: { color: '#FFF', fontSize: 12, fontWeight: '800' },
  recentTypeRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4 },
  recentTypeText: { color: '#FFD400', fontSize: 9, fontWeight: '900', letterSpacing: 0.3 },
  recentExName: { color: '#FFF', fontSize: 13, fontWeight: '800' },
  recentDetail: { color: '#71717A', fontSize: 11, marginTop: 2 },
  deltaPill: {
    backgroundColor: '#FFD400',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    minWidth: 50,
    alignItems: 'center',
  },
  deltaText: { color: '#000', fontSize: 12, fontWeight: '900' },

  // Empty state
  emptyCard: {
    backgroundColor: '#0A0A0A',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#27272A',
    borderStyle: 'dashed',
    marginTop: 8,
  },
  emptyEmoji: { fontSize: 44, marginBottom: 10 },
  emptyTitle: { color: '#FFF', fontSize: 16, fontWeight: '900' },
  emptySub: { color: '#71717A', fontSize: 12, textAlign: 'center', marginTop: 6, lineHeight: 18 },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFD400',
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 10,
    marginTop: 16,
  },
  ctaBtnText: { color: '#000', fontSize: 13, fontWeight: '900' },
});
