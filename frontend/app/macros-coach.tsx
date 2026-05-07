import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import SafeScreen from '../components/SafeScreen';
import { handleProGate } from '../lib/proGate';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

export default function MacrosCoachScreen() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { (async () => {
    try {
      const t = await AsyncStorage.getItem('session_token');
      const r = await fetch(`${BACKEND_URL}/api/insights/macros-coach`, { headers: { Authorization: `Bearer ${t}` } });
      if (r.ok) setData(await r.json());
      else if (await handleProGate(r, router)) { /* handled */ }
    } catch {}
    setLoading(false);
  })(); }, []);

  const colorBySev = (s: string) => s === 'good' ? '#10B981' : s === 'warn' ? '#F59E0B' : s === 'bad' ? '#EF4444' : '#A1A1AA';

  return (
    <SafeScreen>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}><Ionicons name="chevron-back" size={24} color="#FFF" /></TouchableOpacity>
        <Text style={styles.title}>Coach AI · Nutrição</Text>
        <View style={styles.proPill}><Text style={styles.proText}>PRO</Text></View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16 }}>
        {loading ? (<View style={{ padding: 40, alignItems: 'center', gap: 12 }}><ActivityIndicator color="#FFF" /><Text style={{ color: '#A1A1AA', fontSize: 13 }}>Analisando sua semana...</Text></View>) :
         !data ? (<Text style={styles.empty}>Erro ao carregar.</Text>) :
         data.insufficient_data ? (
          <View style={styles.emptyBox}>
            <Ionicons name="information-circle" size={32} color="#A1A1AA" />
            <Text style={styles.emptyTitle}>Dados insuficientes</Text>
            <Text style={styles.emptyDesc}>{data.reason}</Text>
          </View>
        ) : (
          <>
            <View style={styles.banner}>
              <View style={styles.bannerHead}>
                <Text style={styles.botEmoji}>🤖</Text>
                <View>
                  <Text style={styles.botName}>Coach AI · GPT-5.2</Text>
                  <Text style={styles.botSub}>Análise da última semana · {data.week_stats.days_logged} dias</Text>
                </View>
              </View>
              <Text style={styles.summary}>{data.summary}</Text>
            </View>

            <Text style={styles.section}>Médias Semanais</Text>
            <View style={styles.macroRow}>
              <View style={styles.macroBox}><Text style={styles.macroN}>{data.week_stats.avg_kcal}</Text><Text style={styles.macroL}>Kcal</Text></View>
              <View style={styles.macroBox}><Text style={styles.macroN}>{data.week_stats.avg_protein}g</Text><Text style={styles.macroL}>Prot</Text></View>
              <View style={styles.macroBox}><Text style={styles.macroN}>{data.week_stats.avg_carbs}g</Text><Text style={styles.macroL}>Carb</Text></View>
              <View style={styles.macroBox}><Text style={styles.macroN}>{data.week_stats.avg_fat}g</Text><Text style={styles.macroL}>Gord</Text></View>
            </View>

            <Text style={styles.section}>Insights Detectados</Text>
            {data.insights.map((ins: any, i: number) => (
              <View key={i} style={[styles.insight, { borderLeftColor: colorBySev(ins.severity) }]}>
                <Text style={styles.insIcon}>{ins.icon}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.insTitle}>{ins.title}</Text>
                  <Text style={styles.insDesc}>{ins.description}</Text>
                </View>
              </View>
            ))}

            <View style={styles.actionPlan}>
              <Text style={styles.actionTitle}>💡 Plano de Ação Para Próxima Semana</Text>
              {data.action_plan.map((a: string, i: number) => (
                <Text key={i} style={styles.actionStep}><Text style={{ fontWeight: '900', color: '#10B981' }}>{i + 1}.</Text> {a}</Text>
              ))}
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
  empty: { color: '#A1A1AA', textAlign: 'center', padding: 40 },
  emptyBox: { alignItems: 'center', padding: 40, gap: 12 },
  emptyTitle: { color: '#FFF', fontSize: 16, fontWeight: '700' },
  emptyDesc: { color: '#A1A1AA', fontSize: 13, textAlign: 'center' },
  banner: { backgroundColor: '#1a0e2e', borderColor: 'rgba(168,85,247,0.3)', borderWidth: 1, borderRadius: 14, padding: 16, marginBottom: 16 },
  bannerHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  botEmoji: { fontSize: 28 },
  botName: { color: '#FFF', fontSize: 15, fontWeight: '800' },
  botSub: { color: '#C4B5FD', fontSize: 10, fontWeight: '700', textTransform: 'uppercase', marginTop: 2, letterSpacing: 0.5 },
  summary: { backgroundColor: 'rgba(168,85,247,0.08)', borderLeftWidth: 3, borderLeftColor: '#A855F7', padding: 12, borderRadius: 8, color: '#E9D5FF', fontSize: 13, lineHeight: 19 },
  section: { color: '#FFF', fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 6, marginBottom: 10 },
  macroRow: { flexDirection: 'row', gap: 6, marginBottom: 14 },
  macroBox: { flex: 1, alignItems: 'center', padding: 10, backgroundColor: '#0a0a0a', borderRadius: 8, borderColor: '#1F1F22', borderWidth: 1 },
  macroN: { color: '#FFF', fontSize: 14, fontWeight: '900' },
  macroL: { color: '#71717A', fontSize: 9, textTransform: 'uppercase', fontWeight: '700', marginTop: 2 },
  insight: { flexDirection: 'row', gap: 10, padding: 12, backgroundColor: '#0a0a0a', borderColor: '#1F1F22', borderWidth: 1, borderLeftWidth: 3, borderRadius: 10, marginBottom: 8 },
  insIcon: { fontSize: 18 },
  insTitle: { color: '#FFF', fontSize: 13, fontWeight: '700', marginBottom: 3 },
  insDesc: { color: '#A1A1AA', fontSize: 12, lineHeight: 17 },
  actionPlan: { backgroundColor: '#0c1f0a', borderColor: 'rgba(16,185,129,0.3)', borderWidth: 1, borderRadius: 12, padding: 14, marginTop: 14, marginBottom: 30 },
  actionTitle: { color: '#10B981', fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 10 },
  actionStep: { color: '#BBF7D0', fontSize: 13, lineHeight: 21, marginBottom: 6 },
});
