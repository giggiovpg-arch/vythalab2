import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import SafeScreen from '../components/SafeScreen';
import { handleProGate } from '../lib/proGate';
import { haptic } from '../lib/haptic';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

export default function TDEERecalcScreen() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);

  useEffect(() => { (async () => {
    try {
      const t = await AsyncStorage.getItem('session_token');
      const r = await fetch(`${BACKEND_URL}/api/insights/tdee-recalc`, { headers: { Authorization: `Bearer ${t}` } });
      if (r.ok) setData(await r.json());
      else if (await handleProGate(r, router)) { /* handled */ }
    } catch {}
    setLoading(false);
  })(); }, []);

  const apply = async () => {
    if (!data) return;
    setApplying(true);
    haptic.success();
    try {
      const t = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/profile`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
        body: JSON.stringify({ nutrition_goals: { calories: data.suggested_goal, protein: data.suggested_protein_g, carbs: data.suggested_carbs_g, fat: data.suggested_fat_g } }),
      });
      router.back();
    } catch {}
    setApplying(false);
  };

  return (
    <SafeScreen>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}><Ionicons name="chevron-back" size={24} color="#FFF" /></TouchableOpacity>
        <Text style={styles.title}>TDEE Auto-Recalcular</Text>
        <View style={styles.proPill}><Text style={styles.proText}>PRO</Text></View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16 }}>
        {loading ? (<ActivityIndicator color="#FFF" style={{ padding: 40 }} />) :
         !data ? (<Text style={styles.empty}>Erro ao carregar.</Text>) :
         data.insufficient_data ? (
          <View style={styles.empty}>
            <Ionicons name="information-circle" size={32} color="#A1A1AA" />
            <Text style={styles.emptyTitle}>Dados insuficientes</Text>
            <Text style={styles.emptyDesc}>{data.reason}</Text>
          </View>
        ) : (
          <>
            <View style={styles.banner}>
              <Text style={styles.bannerIcon}>📊</Text>
              <Text style={styles.bannerTitle}>Análise concluida</Text>
              <Text style={styles.bannerSub}>{data.weighings_count} pesagens nos últimos {data.days_span} dias</Text>
            </View>

            <View style={styles.compareRow}>
              <View style={styles.compareBox}><Text style={styles.compareLab}>TDEE Antigo</Text><Text style={[styles.compareNum, styles.oldNum]}>{Math.round(data.previous_tdee_estimate)}</Text></View>
              <Text style={styles.arrow}>→</Text>
              <View style={styles.compareBox}><Text style={styles.compareLab}>TDEE Real</Text><Text style={styles.compareNum}>{data.actual_tdee}</Text><Text style={styles.deltaUp}>+{Math.round(data.actual_tdee - data.previous_tdee_estimate)}</Text></View>
            </View>

            <View style={styles.trendCard}>
              <View style={styles.trendRow}><Text style={styles.trendLab}>Tendência semanal</Text><Text style={styles.trendVal}>{data.weekly_delta_kg > 0 ? '+' : ''}{data.weekly_delta_kg} kg/sem</Text></View>
              <View style={styles.trendRow}><Text style={styles.trendLab}>Média consumida</Text><Text style={styles.trendVal}>{data.avg_kcal_consumed} kcal/dia</Text></View>
              <View style={styles.trendRow}><Text style={styles.trendLab}>Mudança peso total</Text><Text style={styles.trendVal}>{data.weight_change_kg > 0 ? '+' : ''}{data.weight_change_kg} kg</Text></View>
            </View>

            <Text style={styles.section}>Nova Meta Sugerida</Text>
            <View style={styles.goalCard}>
              <View style={styles.goalRow}>
                <View style={{ flex: 1 }}><Text style={styles.goalLab}>Calorias diárias</Text><Text style={styles.goalNum}>{data.suggested_goal}</Text></View>
                <Text style={styles.goalDelta}>{data.suggested_goal > data.current_goal ? '+' : ''}{data.suggested_goal - data.current_goal}</Text>
              </View>
              <View style={styles.macroGrid}>
                <View style={styles.macroBox}><Text style={styles.macroN}>{data.suggested_protein_g}g</Text><Text style={styles.macroL}>Prot</Text></View>
                <View style={styles.macroBox}><Text style={styles.macroN}>{data.suggested_carbs_g}g</Text><Text style={styles.macroL}>Carb</Text></View>
                <View style={styles.macroBox}><Text style={styles.macroN}>{data.suggested_fat_g}g</Text><Text style={styles.macroL}>Gord</Text></View>
              </View>
            </View>

            <View style={styles.actions}>
              <TouchableOpacity testID="keep-current-btn" style={styles.btnSec} onPress={() => router.back()}><Text style={styles.btnSecText}>Manter Atual</Text></TouchableOpacity>
              <TouchableOpacity testID="apply-tdee-btn" style={[styles.btnPrim, applying && { opacity: 0.5 }]} onPress={apply} disabled={applying}><Ionicons name="checkmark" size={16} color="#000" /><Text style={styles.btnPrimText}>{applying ? 'Salvando...' : 'Aplicar Sugestão'}</Text></TouchableOpacity>
            </View>
          </>
        )}
      </ScrollView>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderBottomWidth: 1, borderBottomColor: '#1F1F22' },
  backBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '800', color: '#FFF' },
  proPill: { backgroundColor: '#FBBF24', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  proText: { fontSize: 10, fontWeight: '900', color: '#000' },
  empty: { alignItems: 'center', padding: 40, gap: 12 },
  emptyTitle: { color: '#FFF', fontSize: 16, fontWeight: '700' },
  emptyDesc: { color: '#A1A1AA', fontSize: 13, textAlign: 'center' },
  banner: { backgroundColor: '#0c1f2e', borderColor: 'rgba(59,130,246,0.3)', borderWidth: 1, borderRadius: 14, padding: 16, marginBottom: 14, alignItems: 'center' },
  bannerIcon: { fontSize: 28, marginBottom: 6 },
  bannerTitle: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  bannerSub: { color: '#93C5FD', fontSize: 11, marginTop: 4, fontWeight: '600' },
  compareRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  compareBox: { flex: 1, alignItems: 'center', padding: 12, backgroundColor: '#0a0a0a', borderColor: '#27272A', borderWidth: 1, borderRadius: 12 },
  compareLab: { fontSize: 9, color: '#71717A', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: '700', marginBottom: 6 },
  compareNum: { fontSize: 24, fontWeight: '900', color: '#FFF' },
  oldNum: { color: '#71717A', textDecorationLine: 'line-through', fontSize: 18 },
  arrow: { color: '#10B981', fontSize: 20, fontWeight: '900' },
  deltaUp: { color: '#10B981', fontSize: 11, fontWeight: '800', marginTop: 4 },
  trendCard: { backgroundColor: '#0a0a0a', borderColor: '#1F1F22', borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 16 },
  trendRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  trendLab: { color: '#A1A1AA', fontSize: 12 },
  trendVal: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  section: { color: '#FFF', fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 10 },
  goalCard: { backgroundColor: '#0a0a0a', borderColor: '#27272A', borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 16 },
  goalRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  goalLab: { color: '#71717A', fontSize: 10, textTransform: 'uppercase', fontWeight: '700' },
  goalNum: { color: '#FFF', fontSize: 26, fontWeight: '900', letterSpacing: -0.5, marginTop: 2 },
  goalDelta: { color: '#10B981', fontSize: 13, fontWeight: '800' },
  macroGrid: { flexDirection: 'row', gap: 6 },
  macroBox: { flex: 1, alignItems: 'center', padding: 10, backgroundColor: '#000', borderRadius: 8 },
  macroN: { color: '#FFF', fontSize: 14, fontWeight: '900' },
  macroL: { color: '#71717A', fontSize: 9, textTransform: 'uppercase', fontWeight: '700', marginTop: 2 },
  actions: { flexDirection: 'row', gap: 8 },
  btnSec: { flex: 1, padding: 12, borderRadius: 10, borderColor: '#27272A', borderWidth: 1, alignItems: 'center' },
  btnSecText: { color: '#FFF', fontWeight: '700', fontSize: 13 },
  btnPrim: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, padding: 12, borderRadius: 10, backgroundColor: '#FFF' },
  btnPrimText: { color: '#000', fontWeight: '800', fontSize: 13 },
});
