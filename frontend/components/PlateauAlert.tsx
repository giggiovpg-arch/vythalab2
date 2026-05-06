import { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../context/AuthContext';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Plateau {
  exercise_name: string;
  severity: 'light' | 'medium' | 'severe';
  sessions_stuck: number;
  current_weight: number;
  current_reps: number;
  avg_rpe: number | null;
  suggestion_type: string;
  suggestion: string;
  trend: { weight: number; reps: number; date: string }[];
}

const SEVERITY_META: Record<Plateau['severity'], { color: string; bg: string; border: string; label: string }> = {
  light: { color: '#FACC15', bg: '#33270A', border: '#FACC1560', label: 'Atenção' },
  medium: { color: '#F97316', bg: '#331B0A', border: '#F9731680', label: 'Alerta' },
  severe: { color: '#EF4444', bg: '#330A0A', border: '#EF444480', label: 'Crítico' },
};

interface Props {
  refreshKey?: number;
}

export default function PlateauAlert({ refreshKey }: Props) {
  const { user } = useAuth();
  const router = useRouter();
  const [plateaus, setPlateaus] = useState<Plateau[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [detail, setDetail] = useState<Plateau | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setForbidden(false);
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/insights/plateaus?weeks=8`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.status === 403) {
        setForbidden(true);
        setPlateaus([]);
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setPlateaus(data.plateaus || []);
      }
    } catch {
      setPlateaus([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load, refreshKey]);

  // Free user → render Pro teaser
  if (forbidden || !user?.is_pro) {
    return (
      <TouchableOpacity
        testID="plateau-pro-teaser"
        onPress={() => router.push('/paywall')}
        style={styles.teaserCard}
        activeOpacity={0.85}
      >
        <View style={styles.teaserIconBox}>
          <Ionicons name="trending-down" size={18} color="#000" />
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.teaserTopRow}>
            <Text style={styles.teaserTitle}>Detector de Plateau</Text>
            <View style={styles.proPill}>
              <Ionicons name="lock-closed" size={9} color="#000" />
              <Text style={styles.proPillText}>PRO</Text>
            </View>
          </View>
          <Text style={styles.teaserSub}>Saiba quais exercícios estão estagnados e o que fazer</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color="#71717A" />
      </TouchableOpacity>
    );
  }

  if (loading) return null;
  if (plateaus.length === 0) {
    return (
      <View style={styles.allGoodCard}>
        <Text style={styles.allGoodEmoji}>📈</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.allGoodTitle}>Tudo evoluindo</Text>
          <Text style={styles.allGoodSub}>Nenhum exercício em plateau detectado</Text>
        </View>
      </View>
    );
  }

  const top = plateaus[0];
  const meta = SEVERITY_META[top.severity];

  return (
    <>
      <TouchableOpacity
        testID="plateau-card"
        onPress={() => setDetail(top)}
        style={[styles.alertCard, { backgroundColor: meta.bg, borderColor: meta.border }]}
        activeOpacity={0.85}
      >
        <View style={styles.alertHeader}>
          <View style={[styles.severityBadge, { backgroundColor: meta.color }]}>
            <Ionicons name="warning" size={11} color="#000" />
            <Text style={styles.severityBadgeText}>{meta.label.toUpperCase()}</Text>
          </View>
          {plateaus.length > 1 && (
            <Text style={styles.morePill}>+{plateaus.length - 1} mais</Text>
          )}
        </View>
        <Text style={styles.alertTitle} numberOfLines={1}>
          {top.exercise_name} estagnado
        </Text>
        <Text style={styles.alertSub}>
          {top.sessions_stuck} sessões em {top.current_weight}kg × {top.current_reps} reps
          {top.avg_rpe ? ` · RPE ${top.avg_rpe}` : ''}
        </Text>
        <View style={styles.suggestionBox}>
          <Ionicons name="bulb" size={13} color={meta.color} />
          <Text style={[styles.suggestionText, { color: meta.color }]} numberOfLines={2}>
            {top.suggestion}
          </Text>
        </View>
      </TouchableOpacity>

      {/* Detail modal showing all plateaus */}
      <Modal visible={detail !== null} animationType="slide" transparent onRequestClose={() => setDetail(null)}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetTopRow}>
              <Text style={styles.sheetTitle}>Análise de Plateaus</Text>
              <TouchableOpacity onPress={() => setDetail(null)} testID="plateau-close">
                <Ionicons name="close-circle" size={26} color="#71717A" />
              </TouchableOpacity>
            </View>
            <Text style={styles.sheetSub}>Últimas 8 semanas analisadas</Text>

            <ScrollView style={{ maxHeight: 480 }} showsVerticalScrollIndicator={false}>
              {plateaus.map((p, i) => {
                const m = SEVERITY_META[p.severity];
                return (
                  <View key={i} style={[styles.detailRow, { borderColor: m.border }]}>
                    <View style={styles.detailHeader}>
                      <Text style={styles.detailExName}>{p.exercise_name}</Text>
                      <View style={[styles.severityBadge, { backgroundColor: m.color }]}>
                        <Text style={styles.severityBadgeText}>{m.label.toUpperCase()}</Text>
                      </View>
                    </View>
                    <Text style={styles.detailMeta}>
                      {p.sessions_stuck} sessões parado · {p.current_weight}kg × {p.current_reps} reps
                      {p.avg_rpe ? ` · RPE médio ${p.avg_rpe}` : ''}
                    </Text>
                    {/* Mini sparkline */}
                    <View style={styles.spark}>
                      {p.trend.map((t, idx) => (
                        <View key={idx} style={styles.sparkBarWrap}>
                          <View style={[styles.sparkBar, {
                            backgroundColor: m.color,
                            height: Math.max(8, (t.weight / Math.max(...p.trend.map(x => x.weight), 1)) * 30),
                          }]} />
                        </View>
                      ))}
                    </View>
                    <View style={[styles.suggestionBox, { backgroundColor: m.bg, borderColor: m.border, marginTop: 8 }]}>
                      <Ionicons name="bulb" size={13} color={m.color} />
                      <Text style={[styles.suggestionText, { color: m.color }]}>{p.suggestion}</Text>
                    </View>
                  </View>
                );
              })}
            </ScrollView>

            <TouchableOpacity onPress={() => setDetail(null)} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>Fechar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  // Pro teaser (free users)
  teaserCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFD400', borderRadius: 14, padding: 12, marginBottom: 16 },
  teaserIconBox: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  teaserTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  teaserTitle: { color: '#000', fontSize: 13, fontWeight: '900' },
  teaserSub: { color: '#000', fontSize: 11, marginTop: 2, opacity: 0.8 },
  proPill: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#000', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4 },
  proPillText: { color: '#FFD400', fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },

  // No plateaus card
  allGoodCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#0B2014', borderRadius: 14, padding: 12, marginBottom: 16, borderWidth: 1, borderColor: '#22C55E40' },
  allGoodEmoji: { fontSize: 28 },
  allGoodTitle: { color: '#22C55E', fontSize: 13, fontWeight: '900' },
  allGoodSub: { color: '#86EFAC', fontSize: 11, marginTop: 2 },

  // Plateau alert card
  alertCard: { borderRadius: 14, padding: 14, marginBottom: 16, borderWidth: 1 },
  alertHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  severityBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5 },
  severityBadgeText: { color: '#000', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  morePill: { color: '#A1A1AA', fontSize: 10, fontWeight: '700' },
  alertTitle: { color: '#FFF', fontSize: 15, fontWeight: '900' },
  alertSub: { color: '#A1A1AA', fontSize: 11, marginTop: 4 },
  suggestionBox: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, backgroundColor: '#000', padding: 8, borderRadius: 8, borderWidth: 1, borderColor: 'transparent' },
  suggestionText: { fontSize: 11, fontWeight: '700', flex: 1 },

  // Detail modal
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#0A0A0A', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 12, paddingHorizontal: 18, paddingBottom: 28, borderWidth: 1, borderColor: '#1F1F22', maxHeight: '85%' },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#27272A', marginBottom: 12 },
  sheetTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { color: '#FFF', fontSize: 18, fontWeight: '900' },
  sheetSub: { color: '#71717A', fontSize: 11, marginBottom: 14, fontWeight: '600' },
  detailRow: { backgroundColor: '#121214', borderRadius: 12, padding: 12, marginBottom: 10, borderWidth: 1 },
  detailHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  detailExName: { color: '#FFF', fontSize: 14, fontWeight: '800', flex: 1 },
  detailMeta: { color: '#A1A1AA', fontSize: 11, marginTop: 4 },
  spark: { flexDirection: 'row', gap: 4, marginTop: 10, alignItems: 'flex-end', height: 30 },
  sparkBarWrap: { flex: 1, alignItems: 'stretch' },
  sparkBar: { borderRadius: 2, opacity: 0.6 },
  closeBtn: { paddingVertical: 14, alignItems: 'center', marginTop: 10, backgroundColor: '#FFF', borderRadius: 10 },
  closeBtnText: { color: '#000', fontSize: 14, fontWeight: '800' },
});
