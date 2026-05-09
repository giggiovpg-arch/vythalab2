import { View, Text, StyleSheet, TextInput, TouchableOpacity, Alert, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SafeScreen from '../components/SafeScreen';
import { haptic } from '../lib/haptic';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

const GOALS = [
  { id: 'hypertrophy', label: 'Ganhar Músculo', emoji: '💪' },
  { id: 'weight_loss', label: 'Emagrecer', emoji: '🔥' },
  { id: 'strength', label: 'Ganhar Força', emoji: '🏋️' },
  { id: 'endurance', label: 'Resistência', emoji: '🏃' },
  { id: 'maintenance', label: 'Manter Forma', emoji: '⚖️' },
];

const FREQUENCIES = [3, 4, 5, 6];
const LEVELS = [
  { id: 'beginner', label: 'Iniciante' },
  { id: 'intermediate', label: 'Intermediário' },
  { id: 'advanced', label: 'Avançado' },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState('hypertrophy');
  const [frequency, setFrequency] = useState(4);
  const [level, setLevel] = useState('intermediate');
  const [weight, setWeight] = useState('');
  const [height, setHeight] = useState('');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState<'male' | 'female' | ''>('');
  const [saving, setSaving] = useState(false);

  const next = () => { haptic.light(); setStep(s => s + 1); };
  const prev = () => { haptic.light(); setStep(s => Math.max(0, s - 1)); };

  const finish = async () => {
    if (!weight || !height || !age || !sex) {
      Alert.alert('Atenção', 'Preencha todos os campos para finalizar.');
      return;
    }
    setSaving(true);
    haptic.success();
    try {
      const token = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/auth/onboarding`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          primary_goal: goal,
          training_frequency: frequency,
          experience_level: level,
          weight_kg: parseFloat(weight),
          height_cm: parseFloat(height),
          age: parseInt(age),
          sex,
        }),
      });
      router.replace('/(tabs)');
    } catch {
      Alert.alert('Erro', 'Falha ao salvar. Tente novamente.');
    }
    setSaving(false);
  };

  return (
    <SafeScreen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={styles.progressBar}>
          {[0, 1, 2, 3].map(i => <View key={i} style={[styles.progressDot, step >= i && styles.progressDotActive]} />)}
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {step === 0 && (
            <View>
              <Text style={styles.emoji}>👋</Text>
              <Text style={styles.title}>Bem-vindo ao VythaLab!</Text>
              <Text style={styles.subtitle}>Vamos personalizar sua experiência em 4 passos rápidos.</Text>

              <View style={styles.featureBox}>
                <View style={styles.featureRow}><Ionicons name="barbell" size={18} color="#FFF" /><Text style={styles.featureText}>Treinos personalizados com IA</Text></View>
                <View style={styles.featureRow}><Ionicons name="restaurant" size={18} color="#FFF" /><Text style={styles.featureText}>Rastreio de calorias por foto</Text></View>
                <View style={styles.featureRow}><Ionicons name="trophy" size={18} color="#FFF" /><Text style={styles.featureText}>Recordes e progressão automática</Text></View>
                <View style={styles.featureRow}><Ionicons name="flame" size={18} color="#FFF" /><Text style={styles.featureText}>Mais de 35 templates de treino prontos</Text></View>
              </View>
            </View>
          )}

          {step === 1 && (
            <View>
              <Text style={styles.title}>Qual seu objetivo?</Text>
              <Text style={styles.subtitle}>Vamos calibrar suas metas e sugestões.</Text>
              {GOALS.map(g => (
                <TouchableOpacity key={g.id} testID={`goal-${g.id}`} style={[styles.option, goal === g.id && styles.optionActive]} onPress={() => { haptic.light(); setGoal(g.id); }}>
                  <Text style={styles.optionEmoji}>{g.emoji}</Text>
                  <Text style={[styles.optionLabel, goal === g.id && styles.optionLabelActive]}>{g.label}</Text>
                  {goal === g.id && <Ionicons name="checkmark-circle" size={20} color="#000" />}
                </TouchableOpacity>
              ))}
            </View>
          )}

          {step === 2 && (
            <View>
              <Text style={styles.title}>Frequência & Nível</Text>
              <Text style={styles.subtitle}>Quantos dias por semana você treina?</Text>
              <View style={styles.freqRow}>
                {FREQUENCIES.map(f => (
                  <TouchableOpacity key={f} style={[styles.freqBox, frequency === f && styles.freqBoxActive]} onPress={() => { haptic.light(); setFrequency(f); }}>
                    <Text style={[styles.freqNum, frequency === f && { color: '#000' }]}>{f}x</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.subtitle, { marginTop: 24 }]}>Qual seu nível de experiência?</Text>
              {LEVELS.map(l => (
                <TouchableOpacity key={l.id} style={[styles.option, level === l.id && styles.optionActive]} onPress={() => { haptic.light(); setLevel(l.id); }}>
                  <Text style={[styles.optionLabel, level === l.id && styles.optionLabelActive]}>{l.label}</Text>
                  {level === l.id && <Ionicons name="checkmark-circle" size={20} color="#000" />}
                </TouchableOpacity>
              ))}
            </View>
          )}

          {step === 3 && (
            <View>
              <Text style={styles.title}>Sobre você</Text>
              <Text style={styles.subtitle}>Esses dados ajudam a calcular suas metas (TDEE, BMR).</Text>

              <Text style={styles.label}>Sexo</Text>
              <View style={styles.sexRow}>
                <TouchableOpacity testID="sex-male" style={[styles.sexBtn, sex === 'male' && styles.optionActive]} onPress={() => setSex('male')}>
                  <Text style={[styles.sexLabel, sex === 'male' && { color: '#000' }]}>Masculino</Text>
                </TouchableOpacity>
                <TouchableOpacity testID="sex-female" style={[styles.sexBtn, sex === 'female' && styles.optionActive]} onPress={() => setSex('female')}>
                  <Text style={[styles.sexLabel, sex === 'female' && { color: '#000' }]}>Feminino</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>Idade</Text>
              <TextInput testID="age-input" style={styles.input} placeholder="Ex: 28" placeholderTextColor="#52525B" keyboardType="numeric" value={age} onChangeText={setAge} />

              <Text style={styles.label}>Peso (kg)</Text>
              <TextInput testID="weight-input" style={styles.input} placeholder="Ex: 75" placeholderTextColor="#52525B" keyboardType="decimal-pad" value={weight} onChangeText={setWeight} />

              <Text style={styles.label}>Altura (cm)</Text>
              <TextInput testID="height-input" style={styles.input} placeholder="Ex: 175" placeholderTextColor="#52525B" keyboardType="numeric" value={height} onChangeText={setHeight} />
            </View>
          )}
        </ScrollView>

        <View style={styles.footer}>
          {step > 0 && (
            <TouchableOpacity style={styles.btnSecondary} onPress={prev}>
              <Text style={styles.btnSecondaryText}>Voltar</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            testID={step === 3 ? 'finish-onboarding-btn' : 'next-onboarding-btn'}
            style={[styles.btnPrimary, saving && { opacity: 0.5 }]}
            onPress={step === 3 ? finish : next}
            disabled={saving}
          >
            <Text style={styles.btnPrimaryText}>{saving ? 'Salvando...' : step === 3 ? 'Começar' : 'Próximo'}</Text>
            <Ionicons name="arrow-forward" size={18} color="#000" />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  progressBar: { flexDirection: 'row', justifyContent: 'center', gap: 6, paddingVertical: 16 },
  progressDot: { width: 32, height: 4, borderRadius: 2, backgroundColor: '#27272A' },
  progressDotActive: { backgroundColor: '#FFF' },
  content: { padding: 24, paddingBottom: 32 },
  emoji: { fontSize: 56, textAlign: 'center', marginBottom: 16 },
  title: { fontSize: 26, fontWeight: '900', color: '#FFF', textAlign: 'center', marginBottom: 8, letterSpacing: -0.5 },
  subtitle: { fontSize: 14, color: '#A1A1AA', textAlign: 'center', marginBottom: 24, lineHeight: 20 },
  featureBox: { backgroundColor: '#0A0A0A', borderRadius: 14, borderWidth: 1, borderColor: '#27272A', padding: 16, gap: 12, marginTop: 12 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  featureText: { fontSize: 14, color: '#D4D4D8', fontWeight: '500' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A', marginBottom: 8 },
  optionActive: { backgroundColor: '#FFF', borderColor: '#FFF' },
  optionEmoji: { fontSize: 20 },
  optionLabel: { flex: 1, fontSize: 15, fontWeight: '600', color: '#FFF' },
  optionLabelActive: { color: '#000' },
  freqRow: { flexDirection: 'row', gap: 8, marginVertical: 8 },
  freqBox: { flex: 1, paddingVertical: 18, borderRadius: 12, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A', alignItems: 'center' },
  freqBoxActive: { backgroundColor: '#FFF', borderColor: '#FFF' },
  freqNum: { fontSize: 22, fontWeight: '900', color: '#FFF' },
  label: { fontSize: 12, color: '#A1A1AA', marginTop: 16, marginBottom: 6, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: '#0A0A0A', borderRadius: 10, padding: 14, color: '#FFF', fontSize: 16, borderWidth: 1, borderColor: '#27272A' },
  sexRow: { flexDirection: 'row', gap: 8 },
  sexBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A', alignItems: 'center' },
  sexLabel: { fontSize: 14, fontWeight: '600', color: '#FFF' },
  footer: { flexDirection: 'row', gap: 8, padding: 16, borderTopWidth: 1, borderTopColor: '#1F1F22' },
  btnSecondary: { paddingVertical: 14, paddingHorizontal: 20, borderRadius: 12, borderWidth: 1, borderColor: '#27272A' },
  btnSecondaryText: { color: '#FFF', fontSize: 14, fontWeight: '600' },
  btnPrimary: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FFF', paddingVertical: 14, borderRadius: 12 },
  btnPrimaryText: { color: '#000', fontSize: 15, fontWeight: '800' },
});
