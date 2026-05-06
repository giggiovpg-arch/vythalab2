import { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Modal, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Session {
  session_id: string;
  workout_name: string;
  date: string;
  created_at: string;
  total_volume: number;
  duration_minutes: number;
  exercises: any[];
}

interface SessionDetail extends Session {
  summary: {
    total_sets: number;
    completed_sets: number;
    exercises: {
      exercise_name: string;
      sets_completed: number;
      sets_total: number;
      max_weight: number;
      top_reps: number;
      volume: number;
    }[];
  };
}

const formatDate = (iso: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  const today = new Date();
  const isToday = d.toDateString() === today.toDateString();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const isYesterday = d.toDateString() === yesterday.toDateString();
  if (isToday) return 'Hoje';
  if (isYesterday) return 'Ontem';
  const months = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  return `${d.getDate()} ${months[d.getMonth()]}.`;
};

const formatTime = (iso: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
};

interface Props {
  refreshKey?: number;
}

export default function WorkoutHistory({ refreshKey }: Props) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/workout-sessions?limit=30`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setSessions(await res.json());
    } catch (e) {
      console.log('history err', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load, refreshKey]);

  const openDetail = async (session_id: string) => {
    setDetailLoading(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/workout-sessions/${session_id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setDetail(await res.json());
    } catch (e) {
      console.log('detail err', e);
    } finally {
      setDetailLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.card, { alignItems: 'center', padding: 20 }]}>
        <ActivityIndicator color="#FFF" />
      </View>
    );
  }

  if (sessions.length === 0) {
    return (
      <View style={[styles.card, styles.empty]}>
        <Ionicons name="time-outline" size={28} color="#52525B" />
        <Text style={styles.emptyTitle}>Sem treinos finalizados</Text>
        <Text style={styles.emptySub}>Após salvar um treino ele aparece aqui</Text>
      </View>
    );
  }

  return (
    <>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Histórico</Text>
        <Text style={styles.count}>{sessions.length} {sessions.length === 1 ? 'treino' : 'treinos'}</Text>
      </View>
      {sessions.map((s) => (
        <TouchableOpacity
          key={s.session_id}
          testID={`history-session-${s.session_id}`}
          style={styles.row}
          onPress={() => openDetail(s.session_id)}
          activeOpacity={0.85}
        >
          <View style={styles.rowIcon}>
            <Ionicons name="checkmark" size={16} color="#22C55E" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowName} numberOfLines={1}>{s.workout_name}</Text>
            <Text style={styles.rowSub}>
              {formatDate(s.created_at)} · {Math.round(s.total_volume)}kg · {s.duration_minutes}min
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color="#52525B" />
        </TouchableOpacity>
      ))}

      {/* Detail Modal */}
      <Modal visible={detail !== null || detailLoading} animationType="slide" transparent onRequestClose={() => setDetail(null)}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            {detailLoading || !detail ? (
              <View style={{ paddingVertical: 40, alignItems: 'center' }}>
                <ActivityIndicator color="#FFF" />
              </View>
            ) : (
              <ScrollView showsVerticalScrollIndicator={false}>
                <View style={styles.sheetTopRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.detailDate}>{formatDate(detail.created_at)} · {formatTime(detail.created_at)}</Text>
                    <Text style={styles.detailName}>{detail.workout_name}</Text>
                  </View>
                  <TouchableOpacity onPress={() => setDetail(null)}>
                    <Ionicons name="close-circle" size={26} color="#71717A" />
                  </TouchableOpacity>
                </View>

                {/* Stats grid */}
                <View style={styles.statsRow}>
                  <View style={styles.statBox}>
                    <Text style={styles.statValue}>{Math.round(detail.total_volume)}</Text>
                    <Text style={styles.statLabel}>VOLUME (KG)</Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={styles.statValue}>{detail.summary.completed_sets}/{detail.summary.total_sets}</Text>
                    <Text style={styles.statLabel}>SÉRIES</Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={styles.statValue}>{detail.duration_minutes}</Text>
                    <Text style={styles.statLabel}>MIN</Text>
                  </View>
                </View>

                {/* Exercises */}
                <Text style={styles.section}>Exercícios</Text>
                {detail.summary.exercises.map((ex, i) => (
                  <View key={i} style={styles.exRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.exName}>{ex.exercise_name}</Text>
                      <Text style={styles.exDetail}>
                        {ex.sets_completed}/{ex.sets_total} séries · {ex.max_weight}kg × {ex.top_reps} top
                      </Text>
                    </View>
                    <Text style={styles.exVol}>{Math.round(ex.volume)}kg</Text>
                  </View>
                ))}

                <TouchableOpacity onPress={() => setDetail(null)} style={styles.closeBtn}>
                  <Text style={styles.closeBtnText}>Fechar</Text>
                </TouchableOpacity>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#0A0A0A', borderRadius: 12, borderWidth: 1, borderColor: '#27272A', padding: 14 },
  empty: { alignItems: 'center', paddingVertical: 28, gap: 8 },
  emptyTitle: { color: '#A1A1AA', fontSize: 13, fontWeight: '700' },
  emptySub: { color: '#71717A', fontSize: 11 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, marginBottom: 12 },
  title: { color: '#FFF', fontSize: 16, fontWeight: '800' },
  count: { color: '#71717A', fontSize: 11, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#0A0A0A', borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: '#27272A' },
  rowIcon: { width: 32, height: 32, borderRadius: 8, backgroundColor: '#0E2D17', alignItems: 'center', justifyContent: 'center' },
  rowName: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  rowSub: { color: '#71717A', fontSize: 11, marginTop: 2 },

  // Detail sheet
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#0A0A0A', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 12, paddingHorizontal: 18, paddingBottom: 28, borderWidth: 1, borderColor: '#1F1F22', maxHeight: '80%' },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#27272A', marginBottom: 12 },
  sheetTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 16 },
  detailDate: { color: '#71717A', fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  detailName: { color: '#FFF', fontSize: 18, fontWeight: '900', marginTop: 4 },
  statsRow: { flexDirection: 'row', gap: 8, marginBottom: 18 },
  statBox: { flex: 1, backgroundColor: '#121214', borderRadius: 12, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: '#27272A' },
  statValue: { color: '#FFF', fontSize: 20, fontWeight: '900' },
  statLabel: { color: '#71717A', fontSize: 9, fontWeight: '700', marginTop: 4, letterSpacing: 0.5 },
  section: { color: '#A1A1AA', fontSize: 11, fontWeight: '800', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 },
  exRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#121214', borderRadius: 10, padding: 12, marginBottom: 6, borderWidth: 1, borderColor: '#1F1F22', gap: 12 },
  exName: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  exDetail: { color: '#71717A', fontSize: 11, marginTop: 2 },
  exVol: { color: '#22C55E', fontSize: 13, fontWeight: '800' },
  closeBtn: { paddingVertical: 14, alignItems: 'center', marginTop: 12, backgroundColor: '#FFF', borderRadius: 10 },
  closeBtnText: { color: '#000', fontSize: 14, fontWeight: '800' },
});
