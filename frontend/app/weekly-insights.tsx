/**
 * VythaLab — Weekly Insights (Pro)
 * AI-generated weekly summary with wins, concerns, focus, key metric.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SafeScreen from '../components/SafeScreen';
import { handleProGate } from '../lib/proGate';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Insights {
  headline: string;
  wins: string[];
  concerns: string[];
  next_week_focus: string;
  key_metric: { label: string; value: string; unit: string };
  stats: {
    workouts: number;
    total_volume_kg: number;
    runs: number;
    run_km: number;
    avg_calories: number;
    avg_protein: number;
  };
  generated_at: string;
}

export default function WeeklyInsightsScreen() {
  const router = useRouter();
  const [data, setData] = useState<Insights | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const r = await fetch(`${BACKEND_URL}/api/pro/weekly-insights`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (await handleProGate(r, router)) return;
      if (r.ok) setData(await r.json());
      else Alert.alert('Erro', 'Falha ao carregar insights');
    } catch {
      Alert.alert('Erro', 'Falha de conexão');
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  return (
    <SafeScreen includeBottom>
      <LinearGradient colors={['#020617', '#000', '#020617']} style={StyleSheet.absoluteFill} />

      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.iconBtn} testID="wi-back">
          <Ionicons name="chevron-back" size={22} color="#FFF" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Insights Semanais</Text>
        <TouchableOpacity onPress={load} style={s.iconBtn} testID="wi-refresh">
          <Ionicons name="refresh" size={22} color="#FFF" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        {loading ? (
          <View style={s.center}>
            <ActivityIndicator color="#00F5B0" />
            <Text style={s.loadingTxt}>Gerando insights com IA...</Text>
          </View>
        ) : !data ? (
          <View style={s.center}>
            <Ionicons name="sparkles-outline" size={36} color="#52525B" />
            <Text style={s.loadingTxt}>Sem dados na semana ainda</Text>
          </View>
        ) : (
          <>
            {/* Headline */}
            <View style={s.headlineCard}>
              <LinearGradient colors={['rgba(0,245,176,0.15)', '#000']} style={StyleSheet.absoluteFill} />
              <Ionicons name="sparkles" size={24} color="#00F5B0" />
              <Text style={s.headlineText}>{data.headline}</Text>
            </View>

            {/* Key metric */}
            <View style={s.keyMetric}>
              <Text style={s.keyLbl}>{data.key_metric.label}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
                <Text style={s.keyVal}>{data.key_metric.value}</Text>
                <Text style={s.keyUnit}>{data.key_metric.unit}</Text>
              </View>
            </View>

            {/* Stats grid */}
            <View style={s.statsGrid}>
              <Stat icon="barbell" color="#00F5B0" value={data.stats.workouts} label="Treinos" />
              <Stat icon="trending-up" color="#3B82F6" value={data.stats.total_volume_kg} label="Volume kg" />
              <Stat icon="walk" color="#A855F7" value={data.stats.runs} label="Corridas" />
              <Stat icon="speedometer" color="#FACC15" value={`${data.stats.run_km} km`} label="Distância" />
              <Stat icon="flame" color="#EF4444" value={data.stats.avg_calories} label="Cal/dia" />
              <Stat icon="egg" color="#84CC16" value={`${data.stats.avg_protein}g`} label="Proteína/dia" />
            </View>

            {/* Wins */}
            <Text style={s.sectionTitle}>🏆 Vitórias</Text>
            {data.wins.map((w, i) => (
              <View key={i} style={s.bullet}>
                <Ionicons name="checkmark-circle" size={16} color="#22C55E" />
                <Text style={s.bulletText}>{w}</Text>
              </View>
            ))}

            {/* Concerns */}
            {data.concerns?.length > 0 && (
              <>
                <Text style={s.sectionTitle}>⚠️ Atenção</Text>
                {data.concerns.map((c, i) => (
                  <View key={i} style={s.bullet}>
                    <Ionicons name="alert-circle" size={16} color="#FACC15" />
                    <Text style={s.bulletText}>{c}</Text>
                  </View>
                ))}
              </>
            )}

            {/* Next week focus */}
            <View style={s.focusCard}>
              <Ionicons name="flag" size={18} color="#00F5B0" />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={s.focusLbl}>Foco próxima semana</Text>
                <Text style={s.focusText}>{data.next_week_focus}</Text>
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </SafeScreen>
  );
}

function Stat({ icon, color, value, label }: any) {
  return (
    <View style={s.statCard}>
      <Ionicons name={icon} size={20} color={color} />
      <Text style={s.statVal}>{value}</Text>
      <Text style={s.statLbl}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 10 },
  iconBtn: { width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#FFF', fontSize: 20, fontWeight: '900', letterSpacing: -0.4 },
  center: { paddingVertical: 80, alignItems: 'center', gap: 12 },
  loadingTxt: { color: '#A1A1AA', fontSize: 13 },
  headlineCard: { borderRadius: 22, padding: 18, gap: 10, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(0,245,176,0.2)' },
  headlineText: { color: '#FFF', fontSize: 17, lineHeight: 24, fontWeight: '700' },
  keyMetric: { marginTop: 14, padding: 16, borderRadius: 18, backgroundColor: '#0A0A0A', borderWidth: 1, borderColor: '#1F1F22' },
  keyLbl: { color: '#A1A1AA', fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  keyVal: { color: '#FFF', fontSize: 36, fontWeight: '900', letterSpacing: -1 },
  keyUnit: { color: '#A1A1AA', fontSize: 14, fontWeight: '700' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  statCard: { flexBasis: '31%', flexGrow: 1, alignItems: 'center', paddingVertical: 14, paddingHorizontal: 6, backgroundColor: '#0A0A0A', borderWidth: 1, borderColor: '#1F1F22', borderRadius: 16 },
  statVal: { color: '#FFF', fontSize: 16, fontWeight: '900', marginTop: 6 },
  statLbl: { color: '#71717A', fontSize: 10, fontWeight: '700', marginTop: 2 },
  sectionTitle: { color: '#FFF', fontSize: 17, fontWeight: '900', marginTop: 22, marginBottom: 10 },
  bullet: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 6 },
  bulletText: { flex: 1, color: '#E4E4E7', fontSize: 14, lineHeight: 21 },
  focusCard: { marginTop: 22, flexDirection: 'row', alignItems: 'flex-start', padding: 16, borderRadius: 18, backgroundColor: 'rgba(0,245,176,0.08)', borderWidth: 1, borderColor: 'rgba(0,245,176,0.25)' },
  focusLbl: { color: '#00F5B0', fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  focusText: { color: '#FFF', fontSize: 14, marginTop: 4, lineHeight: 20, fontWeight: '700' },
});
