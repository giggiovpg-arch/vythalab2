/**
 * VythaLab — Calculadora de Calorias & Macros (Pro feature).
 *
 * BMR formulas:
 *   - Katch-McArdle (se body_fat informado): BMR = 370 + 21.6 × LBM
 *   - Mifflin-St Jeor (caso contrário):
 *       Homens:   10×kg + 6.25×cm − 5×idade + 5
 *       Mulheres: 10×kg + 6.25×cm − 5×idade − 161
 *
 * Activity multipliers (Harris-Benedict):
 *   sedentary 1.2 · light 1.375 · moderate 1.55 · very 1.725 · extra 1.9
 *
 * Goal adjust on TDEE:
 *   lose: -500 kcal · maintain: 0 · gain: +300 kcal
 *
 * Macro split:
 *   Proteína = 2g por kg de peso → ×4 kcal
 *   Gordura  = 25% das kcal totais → ÷ 9 kcal
 *   Carboidratos = restante kcal ÷ 4
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, Alert, ActivityIndicator, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SafeScreen from '../components/SafeScreen';
import { useAuth } from '../context/AuthContext';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

type Sex = 'm' | 'f';
type Goal = 'lose' | 'maintain' | 'gain';
type Activity = 'sedentary' | 'light' | 'moderate' | 'very' | 'extra';

const ACTIVITY_MULTI: Record<Activity, number> = {
  sedentary: 1.2, light: 1.375, moderate: 1.55, very: 1.725, extra: 1.9,
};
const ACTIVITY_LABEL: Record<Activity, { label: string; sub: string }> = {
  sedentary: { label: 'Sedentário', sub: 'Sem exercício' },
  light:     { label: 'Leve',       sub: '1-3 × por semana' },
  moderate:  { label: 'Moderado',   sub: '3-5 × por semana' },
  very:      { label: 'Intenso',    sub: '6-7 × por semana' },
  extra:     { label: 'Atleta',     sub: '2× por dia / fisicamente intenso' },
};
const GOAL_LABEL: Record<Goal, { label: string; sub: string; color: string; icon: string }> = {
  lose:     { label: 'Perder peso',  sub: '−500 kcal/dia',  color: '#F87171', icon: 'trending-down' },
  maintain: { label: 'Manter peso',  sub: 'Manutenção',     color: '#FBBF24', icon: 'remove' },
  gain:     { label: 'Ganhar massa', sub: '+300 kcal/dia',  color: '#00F5B0', icon: 'trending-up' },
};

export default function MacroCalculator() {
  const router = useRouter();
  const { user } = useAuth();
  const isPro = !!user?.is_pro;

  // Hard guard — free users never see the calculator content.
  useEffect(() => {
    if (user !== undefined && !isPro) {
      router.replace('/paywall');
    }
  }, [user, isPro, router]);

  // While auth still loading or redirecting, show nothing.
  if (!isPro) {
    return (
      <SafeScreen includeBottom>
        <LinearGradient colors={['#020617', '#000000', '#020617']} style={StyleSheet.absoluteFill} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color="#00F5B0" />
        </View>
      </SafeScreen>
    );
  }

  const [sex, setSex] = useState<Sex>('m');
  const [age, setAge] = useState('30');
  const [height, setHeight] = useState('175');
  const [weight, setWeight] = useState('75');
  const [bodyFat, setBodyFat] = useState('');
  const [activity, setActivity] = useState<Activity>('moderate');
  const [goal, setGoal] = useState<Goal>('maintain');
  const [saving, setSaving] = useState(false);
  const [savedOK, setSavedOK] = useState(false);

  const result = useMemo(() => {
    const w = parseFloat(weight);
    const h = parseFloat(height);
    const a = parseInt(age, 10);
    const bf = parseFloat(bodyFat);
    if (!w || !h || !a) return null;

    // ─── BMR ─────────────
    let bmr = 0;
    let method: 'katch' | 'mifflin' = 'mifflin';
    if (bf && bf > 3 && bf < 60) {
      const lbm = w * (1 - bf / 100);
      bmr = 370 + 21.6 * lbm;
      method = 'katch';
    } else {
      bmr = 10 * w + 6.25 * h - 5 * a + (sex === 'm' ? 5 : -161);
    }

    // ─── TDEE ─────────────
    const tdee = bmr * ACTIVITY_MULTI[activity];

    // ─── Goal adjust ──────
    const goalAdj = goal === 'lose' ? -500 : goal === 'gain' ? 300 : 0;
    const calories = Math.round(tdee + goalAdj);

    // ─── Macros split ─────
    // Protein 2g/kg → kcal × 4
    const protein = Math.round(w * 2);
    const proteinKcal = protein * 4;
    // Fat 25% of total kcal → /9
    const fatKcal = calories * 0.25;
    const fat = Math.round(fatKcal / 9);
    // Carbs = remaining kcal /4
    const remainingKcal = calories - proteinKcal - fatKcal;
    const carbs = Math.max(0, Math.round(remainingKcal / 4));

    return {
      bmr: Math.round(bmr),
      tdee: Math.round(tdee),
      calories,
      protein, carbs, fat,
      method,
    };
  }, [sex, age, height, weight, bodyFat, activity, goal]);

  const handleSave = async () => {
    if (!result) return;
    if (!isPro) {
      Alert.alert('Recurso PRO',
        'A calculadora avançada e o auto-update das Metas Nutricionais são exclusivos do VythaLab+.',
        [
          { text: 'Mais tarde' },
          { text: 'Ativar PRO', onPress: () => router.push('/paywall') },
        ]);
      return;
    }
    setSaving(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/nutrition/goals`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          calories: result.calories,
          protein:  result.protein,
          carbs:    result.carbs,
          fat:      result.fat,
        }),
      });
      if (res.ok) {
        setSavedOK(true);
        setTimeout(() => router.back(), 1200);
      } else {
        Alert.alert('Erro', 'Falha ao salvar metas.');
      }
    } catch { Alert.alert('Erro', 'Falha ao salvar metas.'); }
    setSaving(false);
  };

  return (
    <SafeScreen includeBottom>
      <LinearGradient colors={['#020617', '#000000', '#020617']} style={StyleSheet.absoluteFill} />
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        {/* HEADER */}
        <View style={s.headerRow}>
          <TouchableOpacity onPress={() => router.back()} style={s.iconBtn} testID="calc-back">
            <Ionicons name="chevron-back" size={22} color="#FFF" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Calculadora de Macros</Text>
            <Text style={s.subtitle}>Katch-McArdle / Mifflin-St Jeor</Text>
          </View>
          <View style={s.proBadge}>
            <Text style={s.proBadgeText}>+</Text>
          </View>
        </View>

        {/* SEX */}
        <Label>SEXO</Label>
        <View style={s.row2}>
          <Pill active={sex === 'm'} onPress={() => setSex('m')} icon="male" label="Masculino" testID="calc-sex-m" />
          <Pill active={sex === 'f'} onPress={() => setSex('f')} icon="female" label="Feminino" testID="calc-sex-f" />
        </View>

        {/* AGE / HEIGHT / WEIGHT */}
        <Label>DADOS CORPORAIS</Label>
        <View style={s.row3}>
          <Field label="Idade" value={age} onChange={setAge} suffix="anos" testID="calc-age" />
          <Field label="Altura" value={height} onChange={setHeight} suffix="cm" testID="calc-height" />
          <Field label="Peso" value={weight} onChange={setWeight} suffix="kg" testID="calc-weight" />
        </View>

        {/* BODY FAT (optional) */}
        <Label>% GORDURA CORPORAL (opcional)</Label>
        <View style={[s.fieldRow, { marginBottom: 4 }]}>
          <TextInput
            style={s.input}
            keyboardType="decimal-pad"
            value={bodyFat}
            onChangeText={setBodyFat}
            placeholder="Deixe vazio para Mifflin-St Jeor"
            placeholderTextColor="#52525B"
            testID="calc-bf"
          />
          <Text style={s.inputSuffix}>%</Text>
        </View>
        <Text style={s.fieldHint}>
          Se informado, usa fórmula Katch-McArdle (mais precisa).
        </Text>

        {/* ACTIVITY */}
        <Label>NÍVEL DE ATIVIDADE</Label>
        <View style={{ gap: 6 }}>
          {(Object.keys(ACTIVITY_LABEL) as Activity[]).map((k) => (
            <BigRow
              key={k}
              active={activity === k}
              onPress={() => setActivity(k)}
              label={ACTIVITY_LABEL[k].label}
              sub={ACTIVITY_LABEL[k].sub}
              testID={`calc-act-${k}`}
            />
          ))}
        </View>

        {/* GOAL */}
        <Label>OBJETIVO</Label>
        <View style={s.row3}>
          {(Object.keys(GOAL_LABEL) as Goal[]).map((k) => {
            const meta = GOAL_LABEL[k];
            const active = goal === k;
            return (
              <TouchableOpacity
                key={k}
                onPress={() => setGoal(k)}
                style={[s.goalCard, active && { borderColor: meta.color, backgroundColor: `${meta.color}1A` }]}
                testID={`calc-goal-${k}`}
              >
                <Ionicons name={meta.icon as any} size={20} color={active ? meta.color : '#A1A1AA'} />
                <Text style={[s.goalLbl, active && { color: '#FFF' }]}>{meta.label}</Text>
                <Text style={s.goalSub}>{meta.sub}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* RESULT */}
        {result && (
          <View style={s.resultCard}>
            <LinearGradient colors={['rgba(0,245,176,0.10)', 'rgba(0,229,255,0.05)', 'transparent']} style={StyleSheet.absoluteFill} />
            <Text style={s.resultEyebrow}>RESULTADO · {result.method === 'katch' ? 'Katch-McArdle' : 'Mifflin-St Jeor'}</Text>
            <View style={s.resultBigRow}>
              <Text style={s.resultBig}>{result.calories}</Text>
              <Text style={s.resultBigUnit}> kcal/dia</Text>
            </View>
            <Text style={s.resultDescription}>
              BMR {result.bmr} · TDEE {result.tdee} · ajuste por objetivo aplicado.
            </Text>

            <View style={s.macroRow}>
              <MacroCol color="#00F5B0" label="PROTEÍNA" grams={result.protein} />
              <MacroCol color="#0EA5FF" label="CARBOS"   grams={result.carbs} />
              <MacroCol color="#A78BFA" label="GORDURA"  grams={result.fat} />
            </View>

            {savedOK ? (
              <View style={s.savedBox}>
                <Ionicons name="checkmark-circle" size={18} color="#00F5B0" />
                <Text style={s.savedText}>Metas atualizadas!</Text>
              </View>
            ) : (
              <TouchableOpacity
                onPress={handleSave}
                disabled={saving}
                style={[s.saveBtn, !isPro && s.saveBtnLocked]}
                testID="calc-save"
              >
                {saving ? (
                  <ActivityIndicator color="#000" />
                ) : (
                  <>
                    <Ionicons name={isPro ? 'save' : 'lock-closed'} size={15} color="#000" />
                    <Text style={s.saveBtnText}>
                      {isPro ? 'Salvar como Meta Diária' : 'PRO · Salvar Meta Diária'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            )}
          </View>
        )}

        <View style={{ height: 60 }} />
      </ScrollView>
    </SafeScreen>
  );
}

// ─── Sub-components ────────────────────────────────────────
function Label({ children }: { children: string }) {
  return <Text style={s.sectionLabel}>{children}</Text>;
}
function Pill({ active, onPress, icon, label, testID }: any) {
  return (
    <TouchableOpacity onPress={onPress} style={[s.pill, active && s.pillActive]} testID={testID}>
      <Ionicons name={icon} size={16} color={active ? '#000' : '#A1A1AA'} />
      <Text style={[s.pillText, active && { color: '#000' }]}>{label}</Text>
    </TouchableOpacity>
  );
}
function Field({ label, value, onChange, suffix, testID }: any) {
  return (
    <View style={s.fieldCard}>
      <Text style={s.fieldLbl}>{label}</Text>
      <View style={s.fieldRow}>
        <TextInput
          style={s.input} keyboardType="decimal-pad"
          value={value} onChangeText={onChange}
          placeholderTextColor="#52525B" testID={testID}
        />
        <Text style={s.inputSuffix}>{suffix}</Text>
      </View>
    </View>
  );
}
function BigRow({ active, onPress, label, sub, testID }: any) {
  return (
    <TouchableOpacity onPress={onPress} style={[s.bigRow, active && s.bigRowActive]} testID={testID}>
      <View style={{ flex: 1 }}>
        <Text style={[s.bigLbl, active && { color: '#FFF' }]}>{label}</Text>
        <Text style={s.bigSub}>{sub}</Text>
      </View>
      {active && <Ionicons name="checkmark-circle" size={20} color="#00F5B0" />}
    </TouchableOpacity>
  );
}
function MacroCol({ color, label, grams }: { color: string; label: string; grams: number }) {
  return (
    <View style={s.macroCol}>
      <View style={[s.macroDot, { backgroundColor: color }]} />
      <Text style={s.macroLbl}>{label}</Text>
      <Text style={[s.macroVal, { color }]}>{grams}g</Text>
    </View>
  );
}

const s = StyleSheet.create({
  scroll: { padding: 20, paddingBottom: 30 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 22 },
  iconBtn: {
    width: 42, height: 42, borderRadius: 14,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    alignItems: 'center', justifyContent: 'center',
  },
  title: { color: '#FFF', fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  subtitle: { color: '#00E5FF', fontSize: 10, fontWeight: '800', letterSpacing: 0.8, marginTop: 2 },
  proBadge: {
    width: 26, height: 26, borderRadius: 13,
    backgroundColor: '#FBBF24',
    alignItems: 'center', justifyContent: 'center',
  },
  proBadgeText: { color: '#000', fontSize: 16, fontWeight: '900', lineHeight: 18 },

  sectionLabel: {
    color: '#71717A', fontSize: 10, fontWeight: '800', letterSpacing: 1.6,
    marginTop: 22, marginBottom: 10,
  },

  row2: { flexDirection: 'row', gap: 8 },
  row3: { flexDirection: 'row', gap: 8 },

  pill: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 12, borderRadius: 14,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  pillActive: { backgroundColor: '#00F5B0', borderColor: '#00F5B0' },
  pillText: { color: '#A1A1AA', fontSize: 13, fontWeight: '800' },

  fieldCard: { flex: 1 },
  fieldLbl: { color: '#71717A', fontSize: 9, fontWeight: '800', letterSpacing: 0.8, marginBottom: 6 },
  fieldRow: {
    flexDirection: 'row', alignItems: 'center',
    borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(0,0,0,0.30)',
    paddingHorizontal: 10,
  },
  input: { flex: 1, color: '#FFF', fontSize: 16, fontWeight: '800', paddingVertical: Platform.OS === 'ios' ? 11 : 7 },
  inputSuffix: { color: '#71717A', fontSize: 11, fontWeight: '700' },
  fieldHint: { color: '#71717A', fontSize: 11, marginTop: 6, fontStyle: 'italic' },

  bigRow: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12,
    borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  bigRowActive: { borderColor: '#00F5B0', backgroundColor: 'rgba(0,245,176,0.08)' },
  bigLbl: { color: '#A1A1AA', fontSize: 14, fontWeight: '800' },
  bigSub: { color: '#71717A', fontSize: 11, marginTop: 2 },

  goalCard: {
    flex: 1, alignItems: 'center', paddingVertical: 14, paddingHorizontal: 6, gap: 4,
    borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  goalLbl: { color: '#A1A1AA', fontSize: 11, fontWeight: '800', letterSpacing: 0.2 },
  goalSub: { color: '#71717A', fontSize: 9, fontWeight: '600' },

  resultCard: {
    marginTop: 26, padding: 22, borderRadius: 24,
    borderWidth: 1.5, borderColor: 'rgba(0,245,176,0.30)',
    backgroundColor: 'rgba(13,18,28,0.85)',
    overflow: 'hidden',
  },
  resultEyebrow: { color: '#00F5B0', fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  resultBigRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 6 },
  resultBig: { color: '#FFF', fontSize: 44, fontWeight: '900', letterSpacing: -1 },
  resultBigUnit: { color: '#A1A1AA', fontSize: 16, fontWeight: '700' },
  resultDescription: { color: '#71717A', fontSize: 11, marginTop: 4 },

  macroRow: { flexDirection: 'row', gap: 10, marginTop: 20 },
  macroCol: {
    flex: 1, paddingVertical: 12, paddingHorizontal: 8,
    borderRadius: 14, alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.40)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)',
  },
  macroDot: { width: 10, height: 10, borderRadius: 5, marginBottom: 6 },
  macroLbl: { color: '#71717A', fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },
  macroVal: { fontSize: 19, fontWeight: '900', marginTop: 4 },

  saveBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#00F5B0', paddingVertical: 14, borderRadius: 14, marginTop: 18,
  },
  saveBtnLocked: { backgroundColor: '#FBBF24' },
  saveBtnText: { color: '#000', fontSize: 14, fontWeight: '900' },

  savedBox: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 14, marginTop: 18, borderRadius: 14,
    backgroundColor: 'rgba(0,245,176,0.10)',
    borderWidth: 1, borderColor: 'rgba(0,245,176,0.30)',
  },
  savedText: { color: '#00F5B0', fontWeight: '900' },
});
