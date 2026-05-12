import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Alert,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useState } from 'react';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Dumbbell,
  Flame,
  Activity,
  Scale,
  Trophy,
  Utensils,
  SignalLow,
  SignalMedium,
  SignalHigh,
  Ruler,
  Weight,
  CalendarDays,
  Mars,
  Venus,
} from 'lucide-react-native';
import SafeScreen from '../components/SafeScreen';
import { haptic } from '../lib/haptic';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

const ACCENT = '#00F5A0';
const ACCENT_2 = '#00E5FF';
const TEXT = '#FFFFFF';
const MUTED = '#A1A1AA';
const SURFACE = '#0A0F18';
const BORDER = '#1F2937';

// ─── Catalog ────────────────────────────────────────────
const GOALS = [
  { id: 'hypertrophy', label: 'Ganhar Músculo', Icon: Dumbbell, color: '#3B82F6' },
  { id: 'weight_loss', label: 'Emagrecer', Icon: Flame, color: '#F97316' },
  { id: 'strength', label: 'Ganhar Força', Icon: Trophy, color: '#3B82F6' },
  { id: 'endurance', label: 'Resistência', Icon: Activity, color: '#A855F7' },
  { id: 'maintenance', label: 'Manter Forma', Icon: Scale, color: ACCENT_2 },
];

const FREQUENCIES = [3, 4, 5, 6];

const LEVELS: Array<{ id: 'beginner' | 'intermediate' | 'advanced'; label: string; Icon: any }> = [
  { id: 'beginner', label: 'Iniciante', Icon: SignalLow },
  { id: 'intermediate', label: 'Intermediário', Icon: SignalMedium },
  { id: 'advanced', label: 'Avançado', Icon: SignalHigh },
];

/**
 * Onboarding wizard — 4 steps.
 *
 * Visual design follows the VythaLab dark/teal mockup: gradient brand wordmark,
 * 4-segment progress bar, card-style multi-select for goals (max 2), pill
 * cards for frequency, signal-icon rows for experience level, and row-style
 * inputs for body metrics. CTAs use a teal→cyan gradient pill.
 *
 * Data contract is preserved: `PATCH /api/auth/onboarding` is called with the
 * same payload as before. `goals` is sent as a list; the first selected goal
 * is also sent as `primary_goal` for backwards compatibility with backend
 * fields that consume a single goal id.
 */
export default function OnboardingScreen() {
  const router = useRouter();
  const [step, setStep] = useState(0);

  // State (same data as old onboarding)
  const [goals, setGoals] = useState<string[]>(['hypertrophy']);
  const [frequency, setFrequency] = useState(4);
  const [level, setLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');
  const [sex, setSex] = useState<'male' | 'female' | ''>('');
  const [age, setAge] = useState('');
  const [weight, setWeight] = useState('');
  const [height, setHeight] = useState('');
  const [saving, setSaving] = useState(false);

  const next = () => {
    haptic.light();
    setStep((s) => s + 1);
  };
  const prev = () => {
    haptic.light();
    setStep((s) => Math.max(0, s - 1));
  };
  const skip = () => {
    haptic.light();
    setStep((s) => Math.min(3, s + 1));
  };

  const toggleGoal = (id: string) => {
    haptic.light();
    setGoals((prev) => {
      if (prev.includes(id)) return prev.filter((g) => g !== id);
      if (prev.length >= 2) {
        // Replace oldest selection
        return [prev[1], id];
      }
      return [...prev, id];
    });
  };

  const canFinish = !!sex && !!age && !!weight && !!height;

  const finish = async () => {
    if (!canFinish) {
      Alert.alert('Atenção', 'Preencha todos os campos para finalizar.');
      return;
    }
    setSaving(true);
    haptic.success();
    try {
      const token = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/auth/onboarding`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          primary_goal: goals[0] || 'hypertrophy',
          goals,
          training_frequency: frequency,
          experience_level: level,
          weight_kg: parseFloat(weight),
          height_cm: parseFloat(height),
          age: parseInt(age, 10),
          sex,
        }),
      });
      router.replace('/(tabs)');
    } catch {
      Alert.alert('Erro', 'Falha ao salvar. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeScreen>
      <LinearGradient
        colors={['#000814', '#020617', '#000000']}
        style={{ flex: 1 }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ flex: 1 }}
        >
          {/* Top bar: back + skip (steps > 0). Step 0 only shows progress + logo. */}
          {step > 0 && (
            <View style={s.topBar}>
              <TouchableOpacity
                testID="back-onboarding-btn"
                onPress={prev}
                hitSlop={12}
                style={s.topBtn}
              >
                <ArrowLeft size={22} color={TEXT} />
              </TouchableOpacity>
              {step < 3 && (
                <TouchableOpacity onPress={skip} hitSlop={12} testID="skip-onboarding-btn">
                  <Text style={s.skipText}>Pular</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Progress bar — 4 segments. */}
          <View style={s.progressWrap}>
            {[0, 1, 2, 3].map((i) => (
              <View
                key={i}
                style={[s.progressSeg, step >= i && s.progressSegActive]}
              />
            ))}
          </View>

          <ScrollView
            contentContainerStyle={s.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {step === 0 && <WelcomeStep />}
            {step === 1 && <GoalsStep goals={goals} onToggle={toggleGoal} />}
            {step === 2 && (
              <FrequencyLevelStep
                frequency={frequency}
                setFrequency={(f) => {
                  haptic.light();
                  setFrequency(f);
                }}
                level={level}
                setLevel={(l) => {
                  haptic.light();
                  setLevel(l);
                }}
              />
            )}
            {step === 3 && (
              <AboutYouStep
                sex={sex}
                setSex={setSex}
                age={age}
                setAge={setAge}
                weight={weight}
                setWeight={setWeight}
                height={height}
                setHeight={setHeight}
              />
            )}
          </ScrollView>

          {/* Footer CTA(s). */}
          <View style={s.footer}>
            {step > 0 && (
              <TouchableOpacity style={s.btnSecondary} onPress={prev} activeOpacity={0.7}>
                <Text style={s.btnSecondaryText}>Voltar</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              testID={step === 3 ? 'finish-onboarding-btn' : 'next-onboarding-btn'}
              onPress={step === 3 ? finish : next}
              disabled={saving || (step === 1 && goals.length === 0)}
              activeOpacity={0.85}
              style={[
                s.btnPrimaryWrap,
                step === 0 && { flex: 1 },
                (saving || (step === 1 && goals.length === 0)) && { opacity: 0.5 },
              ]}
            >
              <LinearGradient
                colors={[ACCENT, ACCENT_2]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={s.btnPrimary}
              >
                <Text style={s.btnPrimaryText}>
                  {saving ? 'Salvando...' : step === 3 ? 'Começar' : 'Próximo'}
                </Text>
                <ArrowRight size={18} color="#000" strokeWidth={2.5} />
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </LinearGradient>
    </SafeScreen>
  );
}

// ─── Step components ─────────────────────────────────────

function WelcomeStep() {
  return (
    <View style={{ alignItems: 'center' }}>
      {/* VythaLab wordmark with gradient on "ythaLab" part */}
      <View style={s.brandRow}>
        <View style={s.brandIcon}>
          <Text style={s.brandIconText}>V</Text>
        </View>
        <Text style={s.brandText}>ythaLab</Text>
      </View>

      <Text style={s.bigWave}>👋</Text>

      <Text style={s.welcomeTitle}>
        Bem-vindo ao <Text style={{ color: ACCENT_2 }}>VythaLab</Text>!
      </Text>
      <Text style={s.welcomeSubtitle}>
        Vamos personalizar sua experiência em 4 passos rápidos.
      </Text>

      <View style={s.featureCard}>
        <FeatureLine Icon={Dumbbell} label="Treinos personalizados com IA" />
        <FeatureLine Icon={Utensils} label="Rastreio de calorias por foto" />
        <FeatureLine Icon={Trophy} label="Recordes e progressão automática" />
        <FeatureLine Icon={Flame} label="Mais de 35 templates de treino" />
      </View>
    </View>
  );
}

function GoalsStep({ goals, onToggle }: { goals: string[]; onToggle: (id: string) => void }) {
  return (
    <View>
      <Text style={s.questionTitle}>Qual seu principal objetivo?</Text>
      <Text style={s.questionHint}>Escolha até 2 opções</Text>

      <View style={s.goalGrid}>
        {GOALS.map((g) => {
          const active = goals.includes(g.id);
          const Icon = g.Icon;
          return (
            <TouchableOpacity
              key={g.id}
              testID={`goal-${g.id}`}
              activeOpacity={0.8}
              onPress={() => onToggle(g.id)}
              style={[s.goalCard, active && s.goalCardActive]}
            >
              <View style={s.goalCheckCircle}>
                {active ? (
                  <View style={s.goalCheckOn}>
                    <Check size={14} color="#000" strokeWidth={3} />
                  </View>
                ) : (
                  <View style={s.goalCheckOff} />
                )}
              </View>
              <View style={s.goalIconBox}>
                <Icon size={42} color={g.color} strokeWidth={1.6} />
              </View>
              <Text style={[s.goalLabel, active && s.goalLabelActive]}>{g.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

function FrequencyLevelStep({
  frequency,
  setFrequency,
  level,
  setLevel,
}: {
  frequency: number;
  setFrequency: (f: number) => void;
  level: 'beginner' | 'intermediate' | 'advanced';
  setLevel: (l: 'beginner' | 'intermediate' | 'advanced') => void;
}) {
  return (
    <View>
      <Text style={s.questionTitle}>Com que frequência você treina?</Text>

      <View style={s.freqRow}>
        {FREQUENCIES.map((f) => {
          const active = frequency === f;
          return (
            <TouchableOpacity
              key={f}
              testID={`freq-${f}`}
              activeOpacity={0.8}
              onPress={() => setFrequency(f)}
              style={[s.freqCard, active && s.freqCardActive]}
            >
              {active && (
                <View style={s.freqCheck}>
                  <Check size={11} color="#000" strokeWidth={3} />
                </View>
              )}
              <Text style={[s.freqNum, active && { color: ACCENT }]}>{f}x</Text>
              <Text style={s.freqLabel}>/ semana</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={[s.questionTitle, { marginTop: 32 }]}>Qual seu nível de experiência?</Text>

      <View style={{ gap: 10, marginTop: 16 }}>
        {LEVELS.map((lvl) => {
          const active = level === lvl.id;
          const Icon = lvl.Icon;
          return (
            <TouchableOpacity
              key={lvl.id}
              testID={`level-${lvl.id}`}
              activeOpacity={0.8}
              onPress={() => setLevel(lvl.id)}
              style={[s.levelRow, active && s.levelRowActive]}
            >
              <Icon size={22} color={active ? ACCENT : MUTED} strokeWidth={2} />
              <Text style={[s.levelLabel, active && { color: ACCENT }]}>{lvl.label}</Text>
              <View style={s.levelRadioWrap}>
                {active ? (
                  <View style={s.levelRadioOn}>
                    <Check size={12} color="#000" strokeWidth={3} />
                  </View>
                ) : (
                  <View style={s.levelRadioOff} />
                )}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

function AboutYouStep(props: {
  sex: 'male' | 'female' | '';
  setSex: (v: 'male' | 'female' | '') => void;
  age: string;
  setAge: (v: string) => void;
  weight: string;
  setWeight: (v: string) => void;
  height: string;
  setHeight: (v: string) => void;
}) {
  const { sex, setSex, age, setAge, weight, setWeight, height, setHeight } = props;
  return (
    <View>
      <Text style={s.questionTitle}>Conte um pouco sobre você</Text>
      <Text style={s.questionHint}>
        Essas informações nos ajudam a personalizar seu plano.
      </Text>

      {/* Sex selector */}
      <View style={s.sexRow}>
        <TouchableOpacity
          testID="sex-male"
          activeOpacity={0.85}
          onPress={() => setSex('male')}
          style={[s.sexBtn, sex === 'male' && s.sexBtnActive]}
        >
          <Mars size={18} color={sex === 'male' ? ACCENT : MUTED} strokeWidth={2.2} />
          <Text style={[s.sexLabel, sex === 'male' && { color: ACCENT }]}>Masculino</Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="sex-female"
          activeOpacity={0.85}
          onPress={() => setSex('female')}
          style={[s.sexBtn, sex === 'female' && s.sexBtnActive]}
        >
          <Venus size={18} color={sex === 'female' ? ACCENT : MUTED} strokeWidth={2.2} />
          <Text style={[s.sexLabel, sex === 'female' && { color: ACCENT }]}>Feminino</Text>
        </TouchableOpacity>
      </View>

      {/* Inputs */}
      <View style={{ gap: 12, marginTop: 16 }}>
        <InputCard
          Icon={CalendarDays}
          label="Idade"
          value={age}
          onChangeText={setAge}
          suffix="anos"
          placeholder="28"
          keyboardType="numeric"
          testID="age-input"
        />
        <InputCard
          Icon={Weight}
          label="Peso"
          value={weight}
          onChangeText={setWeight}
          suffix="kg"
          placeholder="75"
          keyboardType="numeric"
          testID="weight-input"
        />
        <InputCard
          Icon={Ruler}
          label="Altura"
          value={height}
          onChangeText={setHeight}
          suffix="cm"
          placeholder="175"
          keyboardType="numeric"
          testID="height-input"
        />
      </View>
    </View>
  );
}

// ─── Small reusable widgets ──────────────────────────────

function FeatureLine({ Icon, label }: { Icon: any; label: string }) {
  return (
    <View style={s.featureLine}>
      <Icon size={20} color={ACCENT_2} strokeWidth={1.8} />
      <Text style={s.featureText}>{label}</Text>
    </View>
  );
}

function InputCard(props: {
  Icon: any;
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  suffix: string;
  placeholder: string;
  keyboardType?: 'default' | 'numeric';
  testID?: string;
}) {
  return (
    <View style={s.inputCard}>
      <props.Icon size={20} color={MUTED} strokeWidth={1.8} />
      <Text style={s.inputCardLabel}>{props.label}</Text>
      <TextInput
        testID={props.testID}
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        placeholderTextColor="#3F3F46"
        keyboardType={props.keyboardType || 'default'}
        style={s.inputCardInput}
      />
      <Text style={s.inputCardSuffix}>{props.suffix}</Text>
    </View>
  );
}

// ─── Styles ─────────────────────────────────────────────
const s = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 4,
  },
  topBtn: { padding: 4 },
  skipText: {
    color: ACCENT_2,
    fontSize: 15,
    fontWeight: '700',
  },
  progressWrap: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
  },
  progressSeg: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#27272A',
  },
  progressSegActive: { backgroundColor: ACCENT },
  content: {
    paddingHorizontal: 24,
    paddingBottom: 24,
  },

  // ───── Welcome ─────
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 24,
  },
  brandIcon: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: 'rgba(0,229,255,0.12)',
    borderWidth: 1.5,
    borderColor: ACCENT_2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandIconText: {
    color: ACCENT_2,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -1,
  },
  brandText: {
    color: TEXT,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  bigWave: { fontSize: 90, textAlign: 'center', marginTop: 4, marginBottom: 16 },
  welcomeTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: TEXT,
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  welcomeSubtitle: {
    fontSize: 15,
    color: MUTED,
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 22,
    paddingHorizontal: 8,
  },
  featureCard: {
    width: '100%',
    backgroundColor: SURFACE,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 20,
    gap: 16,
    marginTop: 28,
  },
  featureLine: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  featureText: { color: '#D4D4D8', fontSize: 14, fontWeight: '500', flex: 1 },

  // ───── Questions (steps 1-3 share these) ─────
  questionTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: TEXT,
    textAlign: 'center',
    letterSpacing: -0.4,
  },
  questionHint: {
    fontSize: 14,
    color: MUTED,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 20,
  },

  // ───── Goals (step 1) ─────
  goalGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 8,
  },
  goalCard: {
    width: '47.5%',
    aspectRatio: 1,
    backgroundColor: SURFACE,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: BORDER,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  goalCardActive: {
    borderColor: ACCENT,
    backgroundColor: 'rgba(0,245,160,0.04)',
  },
  goalCheckCircle: {
    position: 'absolute',
    top: 10,
    right: 10,
  },
  goalCheckOn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalCheckOff: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: BORDER,
  },
  goalIconBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalLabel: {
    color: TEXT,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 4,
  },
  goalLabelActive: { color: TEXT },

  // ───── Frequency + Level (step 2) ─────
  freqRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  freqCard: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: BORDER,
    backgroundColor: SURFACE,
    alignItems: 'center',
    position: 'relative',
  },
  freqCardActive: {
    borderColor: ACCENT,
    backgroundColor: 'rgba(0,245,160,0.04)',
  },
  freqCheck: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  freqNum: { color: TEXT, fontSize: 22, fontWeight: '900' },
  freqLabel: { color: MUTED, fontSize: 11, marginTop: 2, fontWeight: '500' },
  levelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: BORDER,
    backgroundColor: SURFACE,
  },
  levelRowActive: {
    borderColor: ACCENT,
    backgroundColor: 'rgba(0,245,160,0.04)',
  },
  levelLabel: { color: TEXT, fontSize: 15, fontWeight: '700', flex: 1 },
  levelRadioWrap: { width: 22, alignItems: 'center' },
  levelRadioOn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelRadioOff: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: BORDER,
  },

  // ───── About You (step 3) ─────
  sexRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
  },
  sexBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: BORDER,
    backgroundColor: SURFACE,
  },
  sexBtnActive: {
    borderColor: ACCENT,
    backgroundColor: 'rgba(0,245,160,0.04)',
  },
  sexLabel: { color: TEXT, fontSize: 15, fontWeight: '700' },
  inputCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: SURFACE,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 16,
    height: 56,
  },
  inputCardLabel: { color: TEXT, fontSize: 15, fontWeight: '600' },
  inputCardInput: {
    flex: 1,
    textAlign: 'right',
    color: TEXT,
    fontSize: 16,
    fontWeight: '600',
    paddingVertical: 0,
  },
  inputCardSuffix: { color: MUTED, fontSize: 13, fontWeight: '500', minWidth: 32 },

  // ───── Footer ─────
  footer: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 8 : 16,
  },
  btnSecondary: {
    paddingHorizontal: 28,
    height: 54,
    borderRadius: 27,
    borderWidth: 1.5,
    borderColor: BORDER,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnSecondaryText: { color: TEXT, fontSize: 15, fontWeight: '700' },
  btnPrimaryWrap: { flex: 1, borderRadius: 27, overflow: 'hidden' },
  btnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 54,
    borderRadius: 27,
  },
  btnPrimaryText: { color: '#000', fontSize: 16, fontWeight: '800', letterSpacing: 0.3 },
});
