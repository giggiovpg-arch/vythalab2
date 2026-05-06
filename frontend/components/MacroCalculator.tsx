import { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  Modal, KeyboardAvoidingView, Platform, Alert, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

type Sex = 'male' | 'female';
type Goal = 'lose' | 'maintain' | 'gain';
type Activity = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';

interface Result {
  bmr: number;
  tdee: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  formula: 'katch-mcardle' | 'mifflin-st-jeor';
}

interface Props {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}

const ACTIVITY_OPTIONS: { key: Activity; label: string; mult: number; desc: string }[] = [
  { key: 'sedentary', label: 'Sedentário', mult: 1.2, desc: 'Pouco ou nenhum exercício' },
  { key: 'light', label: 'Leve', mult: 1.375, desc: '1-3x na semana' },
  { key: 'moderate', label: 'Moderado', mult: 1.55, desc: '3-5x na semana' },
  { key: 'active', label: 'Ativo', mult: 1.725, desc: '6-7x na semana' },
  { key: 'very_active', label: 'Muito Ativo', mult: 1.9, desc: '2x ao dia / atleta' },
];

const GOAL_OPTIONS: { key: Goal; label: string; emoji: string; calMult: number }[] = [
  { key: 'lose', label: 'Perder', emoji: '📉', calMult: 0.8 },
  { key: 'maintain', label: 'Manter', emoji: '⚖️', calMult: 1.0 },
  { key: 'gain', label: 'Ganhar', emoji: '📈', calMult: 1.1 },
];

const calc = (
  sex: Sex,
  weight: number,
  height: number,
  age: number,
  bodyFat: number | null,
  activity: number,
  goalMult: number,
  goal: Goal,
): Result => {
  let bmr: number;
  let formula: Result['formula'];
  if (bodyFat && bodyFat > 0) {
    // Katch-McArdle
    const lbm = weight * (1 - bodyFat / 100);
    bmr = 370 + 21.6 * lbm;
    formula = 'katch-mcardle';
  } else {
    // Mifflin-St Jeor
    bmr = 10 * weight + 6.25 * height - 5 * age + (sex === 'male' ? 5 : -161);
    formula = 'mifflin-st-jeor';
  }
  const tdee = bmr * activity;
  const calories = Math.round(tdee * goalMult);

  // Macros (g/kg based for protein, then split rest)
  const proteinPerKg = goal === 'lose' ? 2.2 : goal === 'gain' ? 1.8 : 2.0;
  const protein = Math.round(weight * proteinPerKg);
  const fatPct = 0.25; // 25% kcal from fat
  const fat = Math.round((calories * fatPct) / 9);
  const proteinKcal = protein * 4;
  const fatKcal = fat * 9;
  const carbsKcal = Math.max(0, calories - proteinKcal - fatKcal);
  const carbs = Math.round(carbsKcal / 4);

  return { bmr: Math.round(bmr), tdee: Math.round(tdee), calories, protein, carbs, fat, formula };
};

export default function MacroCalculator({ visible, onClose, onSaved }: Props) {
  const [sex, setSex] = useState<Sex>('male');
  const [weight, setWeight] = useState('80');
  const [height, setHeight] = useState('175');
  const [age, setAge] = useState('30');
  const [bodyFat, setBodyFat] = useState('');
  const [activity, setActivity] = useState<Activity>('moderate');
  const [goal, setGoal] = useState<Goal>('maintain');
  const [result, setResult] = useState<Result | null>(null);
  const [saving, setSaving] = useState(false);
  const [latestBfHint, setLatestBfHint] = useState<number | null>(null);
  const [latestWeightHint, setLatestWeightHint] = useState<number | null>(null);

  // Prefill from latest body measurement when modal opens
  useEffect(() => {
    if (!visible) return;
    setResult(null);
    (async () => {
      try {
        const token = await AsyncStorage.getItem('session_token');
        const res = await fetch(`${BACKEND_URL}/api/measurements?limit=1`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const arr = await res.json();
          const last = arr && arr.length > 0 ? arr[arr.length - 1] : null;
          if (last) {
            if (last.weight) {
              setWeight(String(last.weight));
              setLatestWeightHint(last.weight);
            }
            if (last.body_fat) {
              setBodyFat(String(last.body_fat));
              setLatestBfHint(last.body_fat);
            }
          }
        }
      } catch {}
    })();
  }, [visible]);

  const computeNow = () => {
    const w = parseFloat(weight);
    const h = parseFloat(height);
    const a = parseInt(age);
    const bf = bodyFat ? parseFloat(bodyFat) : null;
    if (!w || w < 30 || w > 300) return Alert.alert('Erro', 'Peso inválido (30-300 kg)');
    if (!h || h < 100 || h > 250) return Alert.alert('Erro', 'Altura inválida (100-250 cm)');
    if (!a || a < 12 || a > 100) return Alert.alert('Erro', 'Idade inválida (12-100 anos)');
    if (bf !== null && (bf < 3 || bf > 60)) return Alert.alert('Erro', '% Gordura corporal inválida (3-60%)');
    const actMult = ACTIVITY_OPTIONS.find((o) => o.key === activity)!.mult;
    const goalMult = GOAL_OPTIONS.find((o) => o.key === goal)!.calMult;
    const r = calc(sex, w, h, a, bf, actMult, goalMult, goal);
    setResult(r);
  };

  const saveAsGoals = async () => {
    if (!result) return;
    setSaving(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/nutrition/goals`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          calories: result.calories,
          protein: result.protein,
          carbs: result.carbs,
          fat: result.fat,
        }),
      });
      if (res.ok) {
        Alert.alert(
          'Metas atualizadas! 🎯',
          `Calorias: ${result.calories} kcal\nProteína: ${result.protein}g · Carbo: ${result.carbs}g · Gordura: ${result.fat}g`,
          [{ text: 'OK', onPress: () => { onSaved(); onClose(); } }],
        );
      } else {
        Alert.alert('Erro', 'Falha ao salvar');
      }
    } catch {
      Alert.alert('Erro', 'Falha de conexão');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.fullOverlay}>
        <View style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity onPress={onClose} testID="calc-close-btn">
              <Ionicons name="close" size={24} color="#FFF" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Calculadora de Macros</Text>
            <View style={{ width: 24 }} />
          </View>

        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
            <Text style={styles.intro}>
              Calcule sua necessidade calórica e macros usando a fórmula{' '}
              <Text style={{ color: '#FFF', fontWeight: '900' }}>Katch-McArdle</Text>{' '}
              (com fallback Mifflin-St Jeor se não souber sua % de gordura).
            </Text>

            {/* Sex */}
            <Text style={styles.label}>Sexo</Text>
            <View style={styles.row2}>
              {(['male', 'female'] as Sex[]).map((s) => (
                <TouchableOpacity
                  key={s}
                  testID={`calc-sex-${s}`}
                  onPress={() => setSex(s)}
                  style={[styles.pill, sex === s && styles.pillActive]}
                >
                  <Text style={[styles.pillText, sex === s && styles.pillTextActive]}>
                    {s === 'male' ? '♂ Masculino' : '♀ Feminino'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Stats */}
            <View style={styles.statsRow}>
              <View style={styles.statCol}>
                <Text style={styles.label}>Peso (kg)</Text>
                <TextInput
                  testID="calc-weight"
                  style={styles.input}
                  value={weight}
                  onChangeText={setWeight}
                  keyboardType="numeric"
                  selectTextOnFocus
                />
                {latestWeightHint && (
                  <Text style={styles.hint}>Última medida: {latestWeightHint}kg</Text>
                )}
              </View>
              <View style={styles.statCol}>
                <Text style={styles.label}>Altura (cm)</Text>
                <TextInput
                  testID="calc-height"
                  style={styles.input}
                  value={height}
                  onChangeText={setHeight}
                  keyboardType="numeric"
                  selectTextOnFocus
                />
              </View>
              <View style={styles.statCol}>
                <Text style={styles.label}>Idade</Text>
                <TextInput
                  testID="calc-age"
                  style={styles.input}
                  value={age}
                  onChangeText={setAge}
                  keyboardType="numeric"
                  selectTextOnFocus
                />
              </View>
            </View>

            <Text style={styles.label}>% Gordura Corporal (opcional)</Text>
            <TextInput
              testID="calc-bodyfat"
              style={styles.input}
              value={bodyFat}
              onChangeText={setBodyFat}
              keyboardType="numeric"
              placeholder="Ex: 18"
              placeholderTextColor="#52525B"
              selectTextOnFocus
            />
            <Text style={styles.hint}>
              {bodyFat
                ? '✓ Usando Katch-McArdle (mais preciso)'
                : 'Sem gordura corporal → usaremos Mifflin-St Jeor'}
              {latestBfHint && !bodyFat ? ` · última medida: ${latestBfHint}%` : ''}
            </Text>

            {/* Activity */}
            <Text style={[styles.label, { marginTop: 16 }]}>Nível de Atividade</Text>
            {ACTIVITY_OPTIONS.map((o) => (
              <TouchableOpacity
                key={o.key}
                testID={`calc-activity-${o.key}`}
                onPress={() => setActivity(o.key)}
                style={[styles.activityRow, activity === o.key && styles.activityRowActive]}
              >
                <View style={[styles.radio, activity === o.key && styles.radioActive]}>
                  {activity === o.key && <View style={styles.radioDot} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.activityLabel, activity === o.key && { color: '#000' }]}>{o.label}</Text>
                  <Text style={[styles.activityDesc, activity === o.key && { color: '#27272A' }]}>{o.desc}</Text>
                </View>
                <Text style={[styles.activityMult, activity === o.key && { color: '#000' }]}>×{o.mult}</Text>
              </TouchableOpacity>
            ))}

            {/* Goal */}
            <Text style={[styles.label, { marginTop: 16 }]}>Objetivo</Text>
            <View style={styles.row3}>
              {GOAL_OPTIONS.map((o) => (
                <TouchableOpacity
                  key={o.key}
                  testID={`calc-goal-${o.key}`}
                  onPress={() => setGoal(o.key)}
                  style={[styles.goalCard, goal === o.key && styles.goalCardActive]}
                >
                  <Text style={styles.goalEmoji}>{o.emoji}</Text>
                  <Text style={[styles.goalLabel, goal === o.key && { color: '#000' }]}>{o.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Calculate button */}
            <TouchableOpacity testID="calc-compute-btn" onPress={computeNow} style={styles.calcBtn}>
              <Ionicons name="calculator" size={18} color="#000" />
              <Text style={styles.calcBtnText}>Calcular</Text>
            </TouchableOpacity>

            {/* Result */}
            {result && (
              <View style={styles.resultCard}>
                <Text style={styles.resultBadge}>
                  {result.formula === 'katch-mcardle' ? '🎯 Katch-McArdle' : '📊 Mifflin-St Jeor'}
                </Text>
                <View style={styles.resultStats}>
                  <View style={styles.resultStat}>
                    <Text style={styles.resultStatV}>{result.bmr}</Text>
                    <Text style={styles.resultStatL}>BMR</Text>
                  </View>
                  <View style={styles.resultStat}>
                    <Text style={styles.resultStatV}>{result.tdee}</Text>
                    <Text style={styles.resultStatL}>TDEE</Text>
                  </View>
                </View>

                <View style={styles.resultBigCal}>
                  <Text style={styles.resultBigCalV}>{result.calories}</Text>
                  <Text style={styles.resultBigCalL}>kcal/dia · {goal === 'lose' ? 'Déficit' : goal === 'gain' ? 'Superávit' : 'Manutenção'}</Text>
                </View>

                <View style={styles.macrosRow}>
                  <View style={[styles.macroBox, { borderColor: '#3B82F660', backgroundColor: '#0E1B33' }]}>
                    <Text style={[styles.macroV, { color: '#60A5FA' }]}>{result.protein}g</Text>
                    <Text style={styles.macroL}>Proteína</Text>
                  </View>
                  <View style={[styles.macroBox, { borderColor: '#FACC1560', backgroundColor: '#33270A' }]}>
                    <Text style={[styles.macroV, { color: '#FACC15' }]}>{result.carbs}g</Text>
                    <Text style={styles.macroL}>Carbo</Text>
                  </View>
                  <View style={[styles.macroBox, { borderColor: '#F472B660', backgroundColor: '#330F25' }]}>
                    <Text style={[styles.macroV, { color: '#F472B6' }]}>{result.fat}g</Text>
                    <Text style={styles.macroL}>Gordura</Text>
                  </View>
                </View>

                <TouchableOpacity testID="calc-save-btn" onPress={saveAsGoals} disabled={saving} style={styles.saveBtn}>
                  {saving ? (
                    <ActivityIndicator color="#000" />
                  ) : (
                    <>
                      <Ionicons name="checkmark-circle" size={18} color="#000" />
                      <Text style={styles.saveBtnText}>Salvar nas Metas Nutricionais</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            )}

            <View style={{ height: 30 }} />
          </ScrollView>
        </KeyboardAvoidingView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fullOverlay: { flex: 1, backgroundColor: '#000' },
  container: { flex: 1, backgroundColor: '#000' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#27272A' },
  headerTitle: { color: '#FFF', fontSize: 16, fontWeight: '800' },
  scrollContent: { padding: 20 },
  intro: { color: '#A1A1AA', fontSize: 12, lineHeight: 18, marginBottom: 16 },

  label: { color: '#A1A1AA', fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6, marginTop: 8 },
  hint: { color: '#71717A', fontSize: 11, marginTop: 4, fontStyle: 'italic' },
  input: { backgroundColor: '#0A0A0A', borderRadius: 10, padding: 12, color: '#FFF', fontSize: 16, fontWeight: '700', borderWidth: 1, borderColor: '#27272A' },

  row2: { flexDirection: 'row', gap: 8 },
  row3: { flexDirection: 'row', gap: 8 },
  pill: { flex: 1, paddingVertical: 12, alignItems: 'center', borderRadius: 10, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A' },
  pillActive: { backgroundColor: '#FFF', borderColor: '#FFF' },
  pillText: { color: '#A1A1AA', fontSize: 13, fontWeight: '700' },
  pillTextActive: { color: '#000' },

  statsRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  statCol: { flex: 1 },

  activityRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A', marginBottom: 6 },
  activityRowActive: { backgroundColor: '#FFF', borderColor: '#FFF' },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: '#52525B', alignItems: 'center', justifyContent: 'center' },
  radioActive: { borderColor: '#000' },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#000' },
  activityLabel: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  activityDesc: { color: '#71717A', fontSize: 11, marginTop: 2 },
  activityMult: { color: '#A1A1AA', fontSize: 12, fontWeight: '700' },

  goalCard: { flex: 1, paddingVertical: 14, alignItems: 'center', borderRadius: 12, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A' },
  goalCardActive: { backgroundColor: '#FFF', borderColor: '#FFF' },
  goalEmoji: { fontSize: 22, marginBottom: 4 },
  goalLabel: { color: '#FFF', fontSize: 12, fontWeight: '800' },

  calcBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#FFF', paddingVertical: 14, borderRadius: 12, marginTop: 18 },
  calcBtnText: { color: '#000', fontSize: 14, fontWeight: '900' },

  resultCard: { backgroundColor: '#0A0A0A', borderRadius: 14, padding: 18, borderWidth: 1, borderColor: '#27272A', marginTop: 18 },
  resultBadge: { color: '#A1A1AA', fontSize: 11, fontWeight: '800', textAlign: 'center', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 14 },
  resultStats: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  resultStat: { flex: 1, backgroundColor: '#121214', borderRadius: 10, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: '#27272A' },
  resultStatV: { color: '#FFF', fontSize: 18, fontWeight: '900' },
  resultStatL: { color: '#71717A', fontSize: 9, fontWeight: '800', marginTop: 4, textTransform: 'uppercase', letterSpacing: 0.5 },
  resultBigCal: { backgroundColor: '#121214', borderRadius: 12, paddingVertical: 18, alignItems: 'center', borderWidth: 1, borderColor: '#FFF', marginBottom: 12 },
  resultBigCalV: { color: '#FFF', fontSize: 38, fontWeight: '900', letterSpacing: -1 },
  resultBigCalL: { color: '#A1A1AA', fontSize: 11, marginTop: 4, fontWeight: '700' },
  macrosRow: { flexDirection: 'row', gap: 6, marginBottom: 14 },
  macroBox: { flex: 1, paddingVertical: 14, alignItems: 'center', borderRadius: 10, borderWidth: 1 },
  macroV: { fontSize: 18, fontWeight: '900' },
  macroL: { color: '#A1A1AA', fontSize: 9, fontWeight: '800', marginTop: 4, textTransform: 'uppercase', letterSpacing: 0.5 },
  saveBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#22C55E', paddingVertical: 14, borderRadius: 12 },
  saveBtnText: { color: '#000', fontSize: 13, fontWeight: '900' },
});
