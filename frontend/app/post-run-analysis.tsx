/**
 * VythaLab — AI Post-Run Analysis (Pro).
 * Receives a session_id via params, fetches AI analysis from backend.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SafeScreen from '../components/SafeScreen';
import { handleProGate } from '../lib/proGate';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Analysis {
  headline: string;
  highlights: string[];
  improvements: string[];
  trend_insight: string;
  next_workout: string;
}

export default function PostRunAnalysisScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ sid?: string }>();
  const [data, setData] = useState<Analysis | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!params.sid) {
      Alert.alert('Erro', 'Sessão não informada');
      router.back();
      return;
    }
    (async () => {
      try {
        const token = await AsyncStorage.getItem('session_token');
        const r = await fetch(`${BACKEND_URL}/api/pro/post-run-analysis`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ session_id: params.sid }),
        });
        if (await handleProGate(r, router)) return;
        if (r.ok) setData(await r.json());
        else Alert.alert('Erro', 'Falha ao analisar');
      } catch { Alert.alert('Erro', 'Falha de conexão'); }
      setLoading(false);
    })();
  }, [params.sid]);

  return (
    <SafeScreen includeBottom>
      <LinearGradient colors={['#020617', '#000', '#020617']} style={StyleSheet.absoluteFill} />

      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.iconBtn} testID="pr-back">
          <Ionicons name="close" size={22} color="#FFF" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Análise da Corrida</Text>
        <View style={s.iconBtn} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        {loading ? (
          <View style={s.center}>
            <ActivityIndicator color="#22C55E" size="large" />
            <Text style={s.loadingTxt}>IA está analisando sua corrida...</Text>
          </View>
        ) : !data ? (
          <View style={s.center}>
            <Ionicons name="sad-outline" size={36} color="#52525B" />
            <Text style={s.loadingTxt}>Análise indisponível</Text>
          </View>
        ) : (
          <>
            <View style={s.headlineCard}>
              <LinearGradient colors={['rgba(34,197,94,0.18)', '#000']} style={StyleSheet.absoluteFill} />
              <Ionicons name="trophy" size={28} color="#22C55E" />
              <Text style={s.headline}>{data.headline}</Text>
            </View>

            <Text style={s.sectionTitle}>✨ Destaques</Text>
            {data.highlights.map((h, i) => (
              <View key={i} style={s.row}>
                <Ionicons name="checkmark-circle" size={16} color="#22C55E" />
                <Text style={s.rowText}>{h}</Text>
              </View>
            ))}

            <Text style={s.sectionTitle}>📈 Pra Melhorar</Text>
            {data.improvements.map((h, i) => (
              <View key={i} style={s.row}>
                <Ionicons name="trending-up" size={16} color="#FACC15" />
                <Text style={s.rowText}>{h}</Text>
              </View>
            ))}

            <View style={s.trendCard}>
              <Ionicons name="analytics" size={20} color="#3B82F6" />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={s.trendLbl}>Tendência</Text>
                <Text style={s.trendText}>{data.trend_insight}</Text>
              </View>
            </View>

            <View style={s.nextCard}>
              <Ionicons name="flag" size={20} color="#00F5B0" />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={s.nextLbl}>Próxima corrida sugerida</Text>
                <Text style={s.nextText}>{data.next_workout}</Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={() => router.replace('/(tabs)/running')}
              style={s.doneBtn}
              testID="pr-done"
            >
              <Text style={s.doneText}>Voltar pra Corrida</Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </SafeScreen>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 10 },
  iconBtn: { width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#FFF', fontSize: 19, fontWeight: '900', letterSpacing: -0.4 },
  center: { paddingVertical: 80, alignItems: 'center', gap: 14 },
  loadingTxt: { color: '#A1A1AA', fontSize: 14, textAlign: 'center', paddingHorizontal: 30 },
  headlineCard: { padding: 20, borderRadius: 22, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(34,197,94,0.3)', gap: 12 },
  headline: { color: '#FFF', fontSize: 18, fontWeight: '800', lineHeight: 26 },
  sectionTitle: { color: '#FFF', fontSize: 16, fontWeight: '900', marginTop: 22, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 6 },
  rowText: { flex: 1, color: '#E4E4E7', fontSize: 14, lineHeight: 21 },
  trendCard: { marginTop: 22, flexDirection: 'row', alignItems: 'flex-start', padding: 16, borderRadius: 18, backgroundColor: 'rgba(59,130,246,0.08)', borderWidth: 1, borderColor: 'rgba(59,130,246,0.25)' },
  trendLbl: { color: '#3B82F6', fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  trendText: { color: '#FFF', fontSize: 13, marginTop: 4, lineHeight: 19 },
  nextCard: { marginTop: 10, flexDirection: 'row', alignItems: 'flex-start', padding: 16, borderRadius: 18, backgroundColor: 'rgba(0,245,176,0.08)', borderWidth: 1, borderColor: 'rgba(0,245,176,0.25)' },
  nextLbl: { color: '#00F5B0', fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  nextText: { color: '#FFF', fontSize: 14, marginTop: 4, lineHeight: 20, fontWeight: '700' },
  doneBtn: { marginTop: 26, backgroundColor: '#FFF', paddingVertical: 14, borderRadius: 14, alignItems: 'center' },
  doneText: { color: '#000', fontWeight: '900', fontSize: 15 },
});
