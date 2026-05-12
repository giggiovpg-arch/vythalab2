/**
 * Detailed Recovery screen — per-muscle status with hours-until-ready.
 *
 * Reached from the Dashboard "Recuperação" summary card. Replaces the long
 * 12-row recovery list that used to live inline on the dashboard.
 */
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import SafeScreen from '../components/SafeScreen';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Muscle {
  name: string;
  status: string;
  ready_in_hours?: number;
  last_trained?: string;
}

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
};

export default function RecoveryDetailScreen() {
  const router = useRouter();
  const [muscles, setMuscles] = useState<Muscle[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const fetchRecovery = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/recovery`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const r = await res.json();
        setMuscles(r.muscles || r || []);
      }
    } catch (e) { console.log(e); }
  }, []);

  useEffect(() => { fetchRecovery(); }, [fetchRecovery]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchRecovery();
    setRefreshing(false);
  }, [fetchRecovery]);

  const recovered = muscles.filter((m) => m.status === 'ready');
  const recovering = muscles.filter(
    (m) => m.status !== 'ready' && (m.ready_in_hours ?? 0) < 24,
  );
  const fatigued = muscles.filter(
    (m) => m.status !== 'ready' && (m.ready_in_hours ?? 0) >= 24,
  );

  const Section = ({
    title,
    items,
    accent,
  }: {
    title: string;
    items: Muscle[];
    accent: string;
  }) => {
    if (items.length === 0) return null;
    return (
      <View style={s.section}>
        <View style={s.sectionHeader}>
          <View style={[s.dot, { backgroundColor: accent }]} />
          <Text style={s.sectionTitle}>{title}</Text>
          <Text style={[s.sectionCount, { color: accent }]}>{items.length}</Text>
        </View>
        <View style={s.card}>
          {items.map((m, idx) => {
            const hrs = m.ready_in_hours ?? 0;
            const sub = m.status === 'ready'
              ? 'Pronto para treinar'
              : hrs > 0 ? `Pronto em ~${hrs}h` : 'Em recuperação';
            return (
              <View
                key={m.name}
                style={[s.row, idx > 0 && s.rowBorder]}
              >
                <View style={[s.muscleIconBox, { backgroundColor: `${accent}18`, borderColor: `${accent}40` }]}>
                  <Ionicons name="body" size={16} color={accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.muscleName}>{m.name}</Text>
                  <Text style={s.muscleSub}>{sub}</Text>
                </View>
                <View style={[s.statusPill, { borderColor: `${accent}50`, backgroundColor: `${accent}12` }]}>
                  <Text style={[s.statusText, { color: accent }]}>
                    {m.status === 'ready' ? 'Pronto' : 'Recuperando'}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      </View>
    );
  };

  return (
    <SafeScreen includeBottom>
      <LinearGradient
        colors={[C.bg0, C.bg1, '#000']}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View style={s.header}>
        <TouchableOpacity
          testID="back-btn"
          onPress={() => router.back()}
          hitSlop={12}
          style={s.headerBtn}
        >
          <Ionicons name="chevron-back" size={22} color={C.text} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Recuperação Muscular</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={C.text}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Summary header */}
        <View style={s.summaryRow}>
          <SummaryStat count={recovered.length} label="Recuperados" color={C.accent} />
          <SummaryStat count={recovering.length} label="Em recup." color={C.warn} />
          <SummaryStat count={fatigued.length} label="Fadigados" color={C.bad} />
        </View>

        <Text style={s.hint}>
          As janelas de recuperação são estimadas a partir do volume e intensidade
          dos últimos treinos por grupo muscular.
        </Text>

        <Section title="Recuperados" items={recovered} accent={C.accent} />
        <Section title="Em recuperação" items={recovering} accent={C.warn} />
        <Section title="Fadigados" items={fatigued} accent={C.bad} />

        {muscles.length === 0 && (
          <View style={s.empty}>
            <Ionicons name="body-outline" size={36} color={C.textDim} />
            <Text style={s.emptyText}>
              Faça pelo menos um treino para começar a rastrear sua recuperação.
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeScreen>
  );
}

function SummaryStat({
  count, label, color,
}: { count: number; label: string; color: string }) {
  return (
    <View style={[s.summaryStat, { borderColor: `${color}30` }]}>
      <Text style={[s.summaryNum, { color }]}>{count}</Text>
      <Text style={s.summaryLbl}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 8,
    justifyContent: 'space-between',
  },
  headerBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: C.text, fontSize: 16, fontWeight: '800', letterSpacing: -0.2 },
  scroll: { paddingHorizontal: 16, paddingBottom: 32 },
  summaryRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  summaryStat: {
    flex: 1,
    backgroundColor: C.surface,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    alignItems: 'center',
  },
  summaryNum: { fontSize: 28, fontWeight: '900', letterSpacing: -1 },
  summaryLbl: {
    color: C.textMuted,
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginTop: 4,
    letterSpacing: 0.5,
  },
  hint: {
    color: C.textDim,
    fontSize: 12,
    fontWeight: '500',
    marginTop: 18,
    lineHeight: 18,
    paddingHorizontal: 4,
  },
  section: { marginTop: 22 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  sectionTitle: {
    color: C.text,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    flex: 1,
  },
  sectionCount: {
    fontSize: 13,
    fontWeight: '900',
  },
  card: {
    backgroundColor: C.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.surfaceBorder,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  muscleIconBox: {
    width: 34, height: 34, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1,
  },
  muscleName: { color: C.text, fontSize: 14, fontWeight: '700' },
  muscleSub: { color: C.textMuted, fontSize: 11, fontWeight: '500', marginTop: 2 },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.3 },
  empty: { alignItems: 'center', paddingTop: 60, gap: 10 },
  emptyText: {
    color: C.textMuted,
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
    paddingHorizontal: 40,
    lineHeight: 18,
  },
});
