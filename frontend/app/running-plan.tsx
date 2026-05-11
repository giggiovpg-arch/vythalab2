/**
 * VythaLab — AI Running Plan (Pro).
 * View existing plan + generate new plan via AI.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Modal, TextInput, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SafeScreen from '../components/SafeScreen';
import { handleProGate } from '../lib/proGate';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Run {
  day: string;
  type: string;
  distance_km: number;
  pace?: string;
  notes?: string;
}
interface Week {
  week: number;
  focus: string;
  runs: Run[];
}
interface Plan {
  plan_id?: string;
  name: string;
  goal: string;
  weeks: number;
  summary: string;
  schedule: Week[];
  tips: string[];
  created_at?: string;
}

const GOALS = [
  { id: '5k',            label: '5K',           emoji: '🏃' },
  { id: '10k',           label: '10K',          emoji: '💪' },
  { id: 'half_marathon', label: '½ Maratona',  emoji: '🔥' },
  { id: 'marathon',      label: 'Maratona',     emoji: '🏆' },
];

const LEVELS = ['beginner', 'intermediate', 'advanced'];
const LEVEL_LABEL: Record<string, string> = {
  beginner: 'Iniciante', intermediate: 'Intermediário', advanced: 'Avançado',
};

export default function RunningPlanScreen() {
  const router = useRouter();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [goal, setGoal] = useState('5k');
  const [weeks, setWeeks] = useState('8');
  const [runsPerWeek, setRunsPerWeek] = useState('3');
  const [level, setLevel] = useState('intermediate');
  const [targetPace, setTargetPace] = useState('');
  const [expandedWeek, setExpandedWeek] = useState<number | null>(1);

  const load = async () => {
    setLoading(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const r = await fetch(`${BACKEND_URL}/api/pro/running-plan`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (await handleProGate(r, router)) return;
      if (r.ok) {
        const data = await r.json();
        setPlan(data && data.plan_id ? data : null);
      }
    } catch {}
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const generate = async () => {
    setGenerating(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const body: any = {
        goal,
        weeks: parseInt(weeks, 10) || 8,
        runs_per_week: parseInt(runsPerWeek, 10) || 3,
        current_level: level,
      };
      if (targetPace.trim()) body.target_pace = targetPace.trim();
      const r = await fetch(`${BACKEND_URL}/api/pro/running-plan/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      if (await handleProGate(r, router)) { setGenerating(false); setShowForm(false); return; }
      if (r.ok) {
        setPlan(await r.json());
        setShowForm(false);
      } else {
        Alert.alert('Erro', 'Falha ao gerar plano');
      }
    } catch { Alert.alert('Erro', 'Falha de conexão'); }
    setGenerating(false);
  };

  return (
    <SafeScreen includeBottom>
      <LinearGradient colors={['#020617', '#000', '#020617']} style={StyleSheet.absoluteFill} />

      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.iconBtn} testID="rp-back">
          <Ionicons name="chevron-back" size={22} color="#FFF" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Plano de Corrida</Text>
        <TouchableOpacity onPress={() => setShowForm(true)} style={s.iconBtn} testID="rp-new">
          <Ionicons name="sparkles" size={20} color="#00F5B0" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        {loading ? (
          <View style={s.center}>
            <ActivityIndicator color="#00F5B0" />
          </View>
        ) : !plan ? (
          <View style={s.empty}>
            <Ionicons name="trail-sign-outline" size={48} color="#27272A" />
            <Text style={s.emptyTitle}>Sem plano ativo</Text>
            <Text style={s.emptySub}>Gere um plano personalizado com IA pra alcançar seu objetivo</Text>
            <TouchableOpacity onPress={() => setShowForm(true)} style={s.generateBtn} testID="rp-generate">
              <Ionicons name="sparkles" color="#000" size={18} />
              <Text style={s.generateText}>Gerar com IA</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={s.planHero}>
              <LinearGradient colors={['rgba(0,245,176,0.18)', '#000']} style={StyleSheet.absoluteFill} />
              <Text style={s.planGoal}>{plan.goal.toUpperCase()}</Text>
              <Text style={s.planName}>{plan.name}</Text>
              <Text style={s.planSummary}>{plan.summary}</Text>
              <View style={{ flexDirection: 'row', gap: 14, marginTop: 12 }}>
                <View style={s.metaPill}>
                  <Ionicons name="calendar" size={12} color="#00F5B0" />
                  <Text style={s.metaText}>{plan.weeks} semanas</Text>
                </View>
              </View>
            </View>

            <Text style={s.sectionTitle}>Cronograma</Text>
            {plan.schedule.map((wk) => {
              const expanded = expandedWeek === wk.week;
              return (
                <View key={wk.week} style={s.weekCard}>
                  <TouchableOpacity
                    onPress={() => setExpandedWeek(expanded ? null : wk.week)}
                    style={s.weekHeader}
                    activeOpacity={0.8}
                    testID={`rp-week-${wk.week}`}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={s.weekLabel}>SEMANA {wk.week}</Text>
                      <Text style={s.weekFocus}>{wk.focus}</Text>
                    </View>
                    <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color="#A1A1AA" />
                  </TouchableOpacity>
                  {expanded && (
                    <View style={{ gap: 8, marginTop: 12 }}>
                      {wk.runs.map((r, i) => (
                        <View key={i} style={s.runRow}>
                          <View style={s.dayBadge}>
                            <Text style={s.dayText}>{r.day}</Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                              <Text style={s.runType}>{r.type}</Text>
                              <Text style={s.runKm}>• {r.distance_km} km</Text>
                              {r.pace && <Text style={s.runPace}>• {r.pace}/km</Text>}
                            </View>
                            {r.notes && <Text style={s.runNotes}>{r.notes}</Text>}
                          </View>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              );
            })}

            {plan.tips?.length > 0 && (
              <>
                <Text style={s.sectionTitle}>💡 Dicas</Text>
                {plan.tips.map((t, i) => (
                  <View key={i} style={s.tipRow}>
                    <Ionicons name="bulb" size={14} color="#FACC15" />
                    <Text style={s.tipText}>{t}</Text>
                  </View>
                ))}
              </>
            )}
          </>
        )}
      </ScrollView>

      {/* GENERATE FORM MODAL */}
      <Modal visible={showForm} transparent animationType="slide" onRequestClose={() => setShowForm(false)}>
        <View style={s.overlay}>
          <View style={s.sheet}>
            <View style={s.handle} />
            <Text style={s.sheetTitle}>Gerar Plano com IA</Text>

            <Text style={s.label}>Objetivo</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
              {GOALS.map((g) => (
                <TouchableOpacity key={g.id} onPress={() => setGoal(g.id)} style={[s.pill, goal === g.id && s.pillActive]}>
                  <Text style={{ fontSize: 14 }}>{g.emoji}</Text>
                  <Text style={[s.pillText, goal === g.id && { color: '#000', fontWeight: '900' }]}>{g.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={s.label}>Nível</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 14 }}>
              {LEVELS.map((l) => (
                <TouchableOpacity key={l} onPress={() => setLevel(l)} style={[s.pill, level === l && s.pillActive, { flex: 1 }]}>
                  <Text style={[s.pillText, level === l && { color: '#000', fontWeight: '900' }]}>{LEVEL_LABEL[l]}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={s.label}>Semanas</Text>
                <TextInput value={weeks} onChangeText={setWeeks} keyboardType="numeric" style={s.input} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.label}>Corridas/sem</Text>
                <TextInput value={runsPerWeek} onChangeText={setRunsPerWeek} keyboardType="numeric" style={s.input} />
              </View>
            </View>

            <Text style={s.label}>Pace alvo (opcional)</Text>
            <TextInput value={targetPace} onChangeText={setTargetPace} placeholder="Ex: 5:30" placeholderTextColor="#52525B" style={s.input} />

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
              <TouchableOpacity onPress={() => setShowForm(false)} style={s.cancelBtn}>
                <Text style={s.cancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={generate} disabled={generating} style={[s.confirmBtn, generating && { opacity: 0.5 }]} testID="rp-confirm">
                {generating ? <ActivityIndicator color="#000" /> : (
                  <>
                    <Ionicons name="sparkles" color="#000" size={16} />
                    <Text style={s.confirmText}>Gerar</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeScreen>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 10 },
  iconBtn: { width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#FFF', fontSize: 20, fontWeight: '900', letterSpacing: -0.4 },
  center: { paddingVertical: 80, alignItems: 'center' },
  empty: { alignItems: 'center', paddingVertical: 60, gap: 10 },
  emptyTitle: { color: '#FFF', fontSize: 18, fontWeight: '900', marginTop: 8 },
  emptySub: { color: '#A1A1AA', fontSize: 13, textAlign: 'center', paddingHorizontal: 30, lineHeight: 19 },
  generateBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#00F5B0', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 14, marginTop: 12 },
  generateText: { color: '#000', fontWeight: '900', fontSize: 15 },
  planHero: { padding: 18, borderRadius: 22, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(0,245,176,0.25)' },
  planGoal: { color: '#00F5B0', fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  planName: { color: '#FFF', fontSize: 22, fontWeight: '900', marginTop: 4, letterSpacing: -0.5 },
  planSummary: { color: '#E4E4E7', fontSize: 13, marginTop: 8, lineHeight: 19 },
  metaPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: 'rgba(0,245,176,0.10)' },
  metaText: { color: '#00F5B0', fontSize: 11, fontWeight: '800' },
  sectionTitle: { color: '#FFF', fontSize: 17, fontWeight: '900', marginTop: 24, marginBottom: 12 },
  weekCard: { backgroundColor: '#0A0A0A', borderRadius: 16, borderWidth: 1, borderColor: '#1F1F22', padding: 14, marginBottom: 8 },
  weekHeader: { flexDirection: 'row', alignItems: 'center' },
  weekLabel: { color: '#71717A', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  weekFocus: { color: '#FFF', fontSize: 14, fontWeight: '700', marginTop: 2 },
  runRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  dayBadge: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#121214', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#1F1F22' },
  dayText: { color: '#FFF', fontSize: 11, fontWeight: '900', letterSpacing: 0.4 },
  runType: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  runKm: { color: '#A1A1AA', fontSize: 12 },
  runPace: { color: '#22C55E', fontSize: 12, fontWeight: '700' },
  runNotes: { color: '#71717A', fontSize: 11, marginTop: 2 },
  tipRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 6 },
  tipText: { flex: 1, color: '#E4E4E7', fontSize: 13, lineHeight: 19 },

  // Modal
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#0A0A0A', borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, borderTopWidth: 1, borderColor: '#1F1F22' },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#27272A', marginBottom: 14 },
  sheetTitle: { color: '#FFF', fontSize: 18, fontWeight: '900', textAlign: 'center', marginBottom: 18 },
  label: { color: '#71717A', fontSize: 11, fontWeight: '900', letterSpacing: 0.5, marginBottom: 6, marginTop: 4 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, backgroundColor: '#121214', borderWidth: 1, borderColor: '#1F1F22', justifyContent: 'center' },
  pillActive: { backgroundColor: '#00F5B0', borderColor: '#00F5B0' },
  pillText: { color: '#A1A1AA', fontWeight: '700', fontSize: 13 },
  input: { backgroundColor: '#121214', borderRadius: 12, padding: 12, color: '#FFF', fontSize: 14, borderWidth: 1, borderColor: '#1F1F22' },
  cancelBtn: { flex: 1, paddingVertical: 14, borderRadius: 14, alignItems: 'center', backgroundColor: '#121214', borderWidth: 1, borderColor: '#27272A' },
  cancelText: { color: '#A1A1AA', fontWeight: '700' },
  confirmBtn: { flex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 14, borderRadius: 14, backgroundColor: '#00F5B0' },
  confirmText: { color: '#000', fontWeight: '900', fontSize: 15 },
});
