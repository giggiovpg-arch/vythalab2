/**
 * VythaLab — Novo Treino (full-screen page).
 * Visual premium dark · gradiente cyan · counters customizados ·
 * grade de músculos com picker de exercício · busca global · cartão de IA.
 *
 * Integra com:
 *   POST /api/workouts          (criar)
 *   PUT  /api/workouts/{id}     (editar)
 *   GET  /api/workouts/{id}     (carregar p/ edição via param ?id=)
 *   POST /api/ai/generate-workout (sugestão IA)
 */
import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  Alert,
  Modal,
  ActivityIndicator,
  StatusBar,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SafeScreen from '../components/SafeScreen';
import { handleProGate } from '../lib/proGate';
import { isTimerBasedExercise, FULL_BODY_EXERCISES, CARDIO_EXERCISES } from '../lib/cardio';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

const COLORS = {
  bg: '#050505',
  card: '#0A0A0A',
  cardAlt: '#090909',
  border: 'rgba(255,255,255,0.08)',
  primary: '#00F5B0',
  primaryBlue: '#00A8FF',
  text: '#FFFFFF',
  subtext: '#8B8B95',
};

interface Exercise {
  exercise_id: string;
  name: string;
  sets: number;
  reps: number;
  weight: number;
  rest_seconds: number;
}

// Muscle groups with Ionicon names + sample exercises (subset of /(tabs)/workouts.tsx full list)
const MUSCLES: {
  key: string;
  name: string;
  icon: keyof typeof Ionicons.glyphMap;
  exercises: string[];
}[] = [
  {
    key: 'chest',
    name: 'Peito',
    icon: 'body',
    exercises: [
      'Supino Reto (Barra)', 'Supino Reto (Halter)', 'Supino Inclinado (Barra)',
      'Supino Inclinado (Halter)', 'Crucifixo Reto (Halter)', 'Crucifixo Inclinado (Halter)',
      'Peck Deck (Voador)', 'Crossover Alto', 'Flexão de Braço',
      'Flexão Diamante', 'Mergulho nas Paralelas',
    ],
  },
  {
    key: 'back',
    name: 'Costas',
    icon: 'water',
    exercises: [
      'Puxada Frontal (Pegada Aberta)', 'Puxada Frontal (Pegada Fechada)', 'Pulldown na Polia',
      'Remada Curvada (Barra)', 'Remada Curvada (Halter)', 'Remada Baixa (Cabo)',
      'Remada Unilateral (Halter)', 'Barra Fixa (Pronada)', 'Barra Fixa (Supinada)',
      'Levantamento Terra Convencional', 'Hiperextensão (Banco Romano)',
    ],
  },
  {
    key: 'shoulders',
    name: 'Ombros',
    icon: 'man',
    exercises: [
      'Desenvolvimento Militar (Barra)', 'Desenvolvimento (Halter)', 'Desenvolvimento na Máquina',
      'Elevação Lateral (Halter)', 'Elevação Frontal (Halter)', 'Crucifixo Inverso',
      'Face Pull', 'Arnold Press',
    ],
  },
  {
    key: 'traps',
    name: 'Trapézio',
    icon: 'pulse',
    exercises: ['Encolhimento (Barra)', 'Encolhimento (Halter)', 'Remada Alta', 'Shrug Smith'],
  },
  {
    key: 'biceps',
    name: 'Bíceps',
    icon: 'barbell',
    exercises: [
      'Rosca Direta (Barra)', 'Rosca Direta (Halter)', 'Rosca Alternada', 'Rosca Concentrada',
      'Rosca Martelo', 'Rosca Scott', 'Rosca 21', 'Rosca na Polia',
    ],
  },
  {
    key: 'triceps',
    name: 'Tríceps',
    icon: 'barbell',
    exercises: [
      'Tríceps Pulley (Barra)', 'Tríceps Pulley (Corda)', 'Tríceps Francês (Halter)',
      'Tríceps Testa', 'Tríceps Coice', 'Mergulho no Banco', 'Mergulho nas Paralelas',
    ],
  },
  {
    key: 'forearms',
    name: 'Antebraço',
    icon: 'hand-right',
    exercises: ['Rosca Punho (Barra)', 'Rosca Punho Inversa', 'Hammer Curl', 'Farmer Walk'],
  },
  {
    key: 'legs',
    name: 'Pernas',
    icon: 'footsteps',
    exercises: [
      'Agachamento Livre', 'Agachamento Smith', 'Leg Press 45°', 'Leg Press Horizontal',
      'Cadeira Extensora', 'Cadeira Flexora', 'Mesa Flexora', 'Stiff', 'Afundo (Halter)',
      'Búlgaro', 'Hack Squat',
    ],
  },
  {
    key: 'glutes',
    name: 'Glúteos',
    icon: 'fitness',
    exercises: [
      'Hip Thrust (Barra)', 'Glúteo na Máquina', 'Glúteo no Cabo', 'Coice na Polia',
      'Elevação Pélvica (Halter)', 'Cadeira Abdutora',
    ],
  },
  {
    key: 'abs',
    name: 'Abdômen',
    icon: 'pulse',
    exercises: [
      'Abdominal Reto', 'Abdominal Bicicleta', 'Prancha', 'Prancha Lateral',
      'Elevação de Pernas', 'Russian Twist', 'Crunch na Polia',
    ],
  },
  {
    key: 'calves',
    name: 'Panturrilha',
    icon: 'footsteps',
    exercises: [
      'Panturrilha em Pé', 'Panturrilha Sentado', 'Panturrilha no Leg Press',
      'Panturrilha Smith', 'Burrinho na Máquina',
    ],
  },
  {
    key: 'fullbody',
    name: 'Corpo Inteiro',
    icon: 'flame',
    exercises: FULL_BODY_EXERCISES,
  },
  {
    key: 'cardio',
    name: 'Cardio',
    icon: 'heart',
    exercises: CARDIO_EXERCISES,
  },
];

export default function NovoTreinoScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const editingId = params.id || null;

  const [name, setName] = useState('');
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [search, setSearch] = useState('');
  const [musclePickerOpen, setMusclePickerOpen] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(!!editingId);

  // Load workout for editing
  useEffect(() => {
    if (!editingId) return;
    (async () => {
      try {
        const token = await AsyncStorage.getItem('session_token');
        const r = await fetch(`${BACKEND_URL}/api/workouts`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (r.ok) {
          const list = await r.json();
          const w = list.find((x: any) => x.workout_id === editingId);
          if (w) {
            setName(w.name);
            setExercises(w.exercises);
          }
        }
      } catch {}
      setLoading(false);
    })();
  }, [editingId]);

  // Search across all muscle groups
  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < 2) return [];
    return MUSCLES.flatMap((m) =>
      m.exercises
        .filter((ex) => ex.toLowerCase().includes(q))
        .map((ex) => ({ name: ex, group: m.name })),
    ).slice(0, 30);
  }, [search]);

  const addExercise = (n: string) => {
    Keyboard.dismiss();
    const cardio = isTimerBasedExercise(n);
    const ex: Exercise = {
      exercise_id: Math.random().toString(36).substring(2, 9),
      name: n,
      sets: cardio ? 1 : 3,
      reps: cardio ? 20 : 12,     // minutos para cardio, reps para força
      weight: 0,
      rest_seconds: cardio ? 30 : 60,
    };
    setExercises((prev) => [...prev, ex]);
    setMusclePickerOpen(null);
    setSearch('');
  };

  const removeExercise = (id: string) => {
    setExercises((prev) => prev.filter((e) => e.exercise_id !== id));
  };

  const updateExercise = (id: string, field: 'name' | 'sets' | 'reps' | 'weight', value: any) => {
    setExercises((prev) =>
      prev.map((e) => (e.exercise_id === id ? { ...e, [field]: value } : e)),
    );
  };

  const adjust = (id: string, field: 'sets' | 'reps' | 'weight', delta: number, min = 0) => {
    setExercises((prev) =>
      prev.map((e) =>
        e.exercise_id === id ? { ...e, [field]: Math.max(min, e[field] + delta) } : e,
      ),
    );
  };

  const saveWorkout = async () => {
    if (!name.trim()) {
      Alert.alert('Nome obrigatório', 'Dê um nome ao seu treino');
      return;
    }
    if (exercises.length === 0) {
      Alert.alert('Sem exercícios', 'Adicione pelo menos um exercício');
      return;
    }
    setSaving(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const url = editingId
        ? `${BACKEND_URL}/api/workouts/${editingId}`
        : `${BACKEND_URL}/api/workouts`;
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name, exercises }),
      });
      if (res.ok) {
        router.back();
      } else if (res.status === 403) {
        const j = await res.json().catch(() => ({}));
        if (j.detail === 'WORKOUT_LIMIT_REACHED') {
          Alert.alert(
            'Limite atingido',
            'Usuários Free podem ter no máximo 3 treinos. Faça upgrade para Pro!',
            [
              { text: 'Cancelar' },
              { text: 'Ver Pro', onPress: () => router.push('/paywall') },
            ],
          );
        } else if (await handleProGate(res, router)) {
          // handled
        }
      } else {
        Alert.alert('Erro', 'Falha ao salvar treino');
      }
    } catch {
      Alert.alert('Erro', 'Falha na conexão');
    } finally {
      setSaving(false);
    }
  };

  const generateAI = async () => {
    setAiLoading(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/ai/generate-workout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          goal: 'hypertrophy',
          focus: 'full_body',
          equipment: ['dumbbells', 'barbell', 'machines'],
          duration_minutes: 45,
          experience_level: 'intermediate',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const exs = (data.exercises || []).map((ex: any, i: number) => ({
          exercise_id: `ai_${Date.now()}_${i}`,
          name: ex.name,
          sets: ex.sets || 3,
          reps: ex.reps || 12,
          weight: ex.weight || 0,
          rest_seconds: ex.rest_seconds || 60,
        }));
        if (!name.trim()) setName(data.name || 'Treino IA');
        setExercises((prev) => [...prev, ...exs]);
      } else if (await handleProGate(res, router)) {
        // pro-gated
      } else {
        Alert.alert('Erro', 'Falha ao gerar treino com IA');
      }
    } catch {
      Alert.alert('Erro', 'Falha na conexão');
    } finally {
      setAiLoading(false);
    }
  };

  // ─── Counter component ───
  const Counter = ({
    label,
    value,
    onMinus,
    onPlus,
    onEdit,
  }: {
    label: string;
    value: number;
    onMinus: () => void;
    onPlus: () => void;
    onEdit?: (val: string) => void;
  }) => (
    <View style={{ flex: 1 }}>
      <Text style={s.counterLabel}>{label}</Text>
      <View style={s.counterCard}>
        <TextInput
          value={String(value)}
          onChangeText={(t) => onEdit && onEdit(t)}
          keyboardType="numeric"
          style={s.counterValue}
          editable={!!onEdit}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <TouchableOpacity onPress={onMinus} style={s.counterBtn} activeOpacity={0.7}>
            <Text style={s.counterBtnText}>−</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onPlus} style={s.counterBtn} activeOpacity={0.7}>
            <Text style={s.counterBtnText}>+</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );

  if (loading) {
    return (
      <SafeScreen includeBottom>
        <View style={s.center}>
          <ActivityIndicator color={COLORS.primary} />
        </View>
      </SafeScreen>
    );
  }

  return (
    <SafeScreen includeBottom>
      <StatusBar barStyle="light-content" />
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: COLORS.bg }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={s.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* HEADER */}
          <View style={s.header}>
            <TouchableOpacity
              onPress={() => router.back()}
              style={s.headerSide}
              testID="nt-close"
            >
              <Ionicons name="close" size={28} color="#FFF" />
            </TouchableOpacity>

            <Text style={s.headerTitle}>{editingId ? 'Editar Treino' : 'Novo Treino'}</Text>

            <TouchableOpacity
              onPress={saveWorkout}
              style={s.headerSide}
              disabled={saving}
              testID="nt-save"
            >
              {saving ? (
                <ActivityIndicator color={COLORS.primary} />
              ) : (
                <Text style={s.saveText}>Salvar</Text>
              )}
            </TouchableOpacity>
          </View>

          {/* WORKOUT NAME */}
          <View style={s.nameCard}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Nome do treino"
              placeholderTextColor={COLORS.subtext}
              style={s.nameInput}
              testID="nt-name-input"
            />
            <Ionicons name="barbell" color={COLORS.primary} size={26} />
          </View>

          {/* EXERCÍCIOS HEADER */}
          <View style={s.sectionHeaderRow}>
            <Text style={s.sectionLabel}>EXERCÍCIOS</Text>

            {exercises.length > 0 && (
              <TouchableOpacity
                style={s.addExerciseBtn}
                onPress={() => setMusclePickerOpen('all')}
                testID="nt-add-exercise"
              >
                <Ionicons name="add" color={COLORS.primary} size={20} />
                <Text style={s.addExerciseText}>Adicionar</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* EXERCISES LIST */}
          {exercises.length === 0 ? (
            <View style={s.emptyExercises}>
              <Ionicons name="barbell-outline" size={36} color="#27272A" />
              <Text style={s.emptyExercisesText}>
                Nenhum exercício ainda. Escolha um músculo abaixo, busque ou peça à IA 👇
              </Text>
            </View>
          ) : (
            exercises.map((ex, idx) => (
              <View key={ex.exercise_id} style={s.exerciseCard}>
                <View style={{ flexDirection: 'row' }}>
                  {/* Number badge */}
                  <View style={s.numBadgeWrap}>
                    <View style={s.numBadge}>
                      <Text style={s.numBadgeText}>{idx + 1}</Text>
                    </View>
                  </View>

                  {/* Content */}
                  <View style={{ flex: 1 }}>
                    <View style={s.exerciseTopRow}>
                      <View style={s.exerciseInputBox}>
                        <TextInput
                          value={ex.name}
                          onChangeText={(t) => updateExercise(ex.exercise_id, 'name', t)}
                          placeholder="Nome do exercício"
                          placeholderTextColor={COLORS.subtext}
                          style={s.exerciseInput}
                        />
                        <Ionicons name="search" color={COLORS.primary} size={22} />
                      </View>
                      <TouchableOpacity
                        style={s.trashBtn}
                        onPress={() => removeExercise(ex.exercise_id)}
                        testID={`nt-remove-${ex.exercise_id}`}
                      >
                        <Ionicons name="trash-outline" color="#A0A0AA" size={22} />
                      </TouchableOpacity>
                    </View>

                    {isTimerBasedExercise(ex.name) ? (
                      <>
                        <View style={s.cardioBadge}>
                          <Ionicons name="timer-outline" color={COLORS.primary} size={14} />
                          <Text style={s.cardioBadgeText}>CARDIO / TIMER</Text>
                        </View>
                        <View style={{ flexDirection: 'row', gap: 10 }}>
                          <Counter
                            label="BLOCOS"
                            value={ex.sets}
                            onMinus={() => adjust(ex.exercise_id, 'sets', -1, 1)}
                            onPlus={() => adjust(ex.exercise_id, 'sets', 1)}
                            onEdit={(v) =>
                              updateExercise(ex.exercise_id, 'sets', parseInt(v, 10) || 0)
                            }
                          />
                          <Counter
                            label="DURAÇÃO (MIN)"
                            value={ex.reps}
                            onMinus={() => adjust(ex.exercise_id, 'reps', -1, 1)}
                            onPlus={() => adjust(ex.exercise_id, 'reps', 1)}
                            onEdit={(v) =>
                              updateExercise(ex.exercise_id, 'reps', parseInt(v, 10) || 0)
                            }
                          />
                          <Counter
                            label="DISTÂNCIA (KM)"
                            value={ex.weight}
                            onMinus={() => adjust(ex.exercise_id, 'weight', -1, 0)}
                            onPlus={() => adjust(ex.exercise_id, 'weight', 1)}
                            onEdit={(v) =>
                              updateExercise(ex.exercise_id, 'weight', parseFloat(v) || 0)
                            }
                          />
                        </View>
                      </>
                    ) : (
                      <View style={{ flexDirection: 'row', gap: 10 }}>
                        <Counter
                          label="SÉRIES"
                          value={ex.sets}
                          onMinus={() => adjust(ex.exercise_id, 'sets', -1, 1)}
                          onPlus={() => adjust(ex.exercise_id, 'sets', 1)}
                          onEdit={(v) =>
                            updateExercise(ex.exercise_id, 'sets', parseInt(v, 10) || 0)
                          }
                        />
                        <Counter
                          label="REPS"
                          value={ex.reps}
                          onMinus={() => adjust(ex.exercise_id, 'reps', -1, 1)}
                          onPlus={() => adjust(ex.exercise_id, 'reps', 1)}
                          onEdit={(v) =>
                            updateExercise(ex.exercise_id, 'reps', parseInt(v, 10) || 0)
                          }
                        />
                        <Counter
                          label="PESO (KG)"
                          value={ex.weight}
                          onMinus={() => adjust(ex.exercise_id, 'weight', -1, 0)}
                          onPlus={() => adjust(ex.exercise_id, 'weight', 1)}
                          onEdit={(v) =>
                            updateExercise(ex.exercise_id, 'weight', parseFloat(v) || 0)
                          }
                        />
                      </View>
                    )}
                  </View>
                </View>
              </View>
            ))
          )}

          {/* MUSCLE TITLE */}
          <Text style={[s.sectionLabel, { marginTop: 24, marginBottom: 18 }]}>
            ADICIONAR POR MÚSCULO
          </Text>

          {/* SEARCH */}
          <View style={s.searchBox}>
            <Ionicons name="search" color={COLORS.primary} size={24} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Buscar exercício (ex: supino, agachamento...)"
              placeholderTextColor={COLORS.subtext}
              style={s.searchInput}
              testID="nt-search-input"
            />
            {search.length > 0 && (
              <TouchableOpacity onPress={() => setSearch('')}>
                <Ionicons name="close-circle" color={COLORS.subtext} size={20} />
              </TouchableOpacity>
            )}
          </View>

          {/* SEARCH RESULTS */}
          {searchResults.length > 0 ? (
            <View style={{ marginBottom: 24 }}>
              {searchResults.map((r, i) => (
                <TouchableOpacity
                  key={`${r.name}-${i}`}
                  style={s.searchResultItem}
                  onPress={() => addExercise(r.name)}
                  testID={`nt-search-add-${i}`}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={s.searchResultName}>{r.name}</Text>
                    <Text style={s.searchResultGroup}>{r.group}</Text>
                  </View>
                  <Ionicons name="add-circle" color={COLORS.primary} size={26} />
                </TouchableOpacity>
              ))}
            </View>
          ) : (
            // MUSCLE GRID (only show when not searching)
            <View style={s.muscleGrid}>
              {MUSCLES.map((m) => (
                <TouchableOpacity
                  key={m.key}
                  style={s.muscleCard}
                  onPress={() => setMusclePickerOpen(m.key)}
                  testID={`nt-muscle-${m.key}`}
                >
                  <Ionicons name={m.icon} color={COLORS.primary} size={26} />
                  <Text style={s.muscleName}>{m.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* AI CARD */}
          <TouchableOpacity
            style={s.aiCard}
            onPress={generateAI}
            disabled={aiLoading}
            activeOpacity={0.85}
            testID="nt-ai-card"
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
              <View style={s.aiIconCircle}>
                {aiLoading ? (
                  <ActivityIndicator color={COLORS.primary} />
                ) : (
                  <Text style={{ fontSize: 26 }}>✨</Text>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.aiTitle}>Sugestão com IA</Text>
                <Text style={s.aiSub}>Deixe a IA montar um treino completo para você.</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" color="#FFF" size={26} />
          </TouchableOpacity>

          <View style={{ height: 30 }} />
        </ScrollView>
      </KeyboardAvoidingView>

      {/* MUSCLE PICKER MODAL */}
      <Modal
        visible={musclePickerOpen !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setMusclePickerOpen(null)}
      >
        <View style={s.overlay}>
          <View style={s.sheet}>
            <View style={s.sheetHandle} />
            <Text style={s.sheetTitle}>
              {musclePickerOpen === 'all'
                ? 'Adicionar Exercício'
                : MUSCLES.find((m) => m.key === musclePickerOpen)?.name || ''}
            </Text>
            <Text style={s.sheetSub}>Toque para adicionar ao treino</Text>

            <ScrollView style={{ maxHeight: 460 }}>
              {(musclePickerOpen === 'all'
                ? MUSCLES.flatMap((m) => m.exercises.map((ex) => ({ name: ex, group: m.name })))
                : (
                    MUSCLES.find((m) => m.key === musclePickerOpen)?.exercises || []
                  ).map((ex) => ({ name: ex, group: '' }))
              ).map((r, i) => (
                <TouchableOpacity
                  key={`${r.name}-${i}`}
                  style={s.sheetItem}
                  onPress={() => addExercise(r.name)}
                  testID={`nt-pick-${i}`}
                >
                  <Ionicons name="barbell" size={18} color={COLORS.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.sheetItemText}>{r.name}</Text>
                    {r.group ? <Text style={s.sheetItemGroup}>{r.group}</Text> : null}
                  </View>
                  <Ionicons name="add-circle" color={COLORS.primary} size={22} />
                </TouchableOpacity>
              ))}
            </ScrollView>

            <TouchableOpacity style={s.cancelBtn} onPress={() => setMusclePickerOpen(null)}>
              <Text style={s.cancelBtnText}>Fechar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeScreen>
  );
}

const s = StyleSheet.create({
  scrollContent: { paddingHorizontal: 18, paddingBottom: 60 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.bg },

  // HEADER
  header: {
    marginTop: 8,
    marginBottom: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerSide: { minWidth: 70 },
  headerTitle: { color: COLORS.text, fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  saveText: {
    color: COLORS.primary,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'right',
  },

  // NAME
  nameCard: {
    backgroundColor: COLORS.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 18,
    height: 76,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 28,
  },
  nameInput: { flex: 1, color: COLORS.text, fontSize: 19, fontWeight: '600' },

  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sectionLabel: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 1,
  },
  addExerciseBtn: {
    backgroundColor: '#0B0B0B',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  addExerciseText: { color: COLORS.text, fontSize: 14, fontWeight: '700' },

  // EMPTY
  emptyExercises: {
    alignItems: 'center',
    paddingVertical: 40,
    backgroundColor: COLORS.cardAlt,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 28,
    paddingHorizontal: 20,
    gap: 14,
  },
  emptyExercisesText: {
    color: COLORS.subtext,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },

  // EXERCISE CARD
  exerciseCard: {
    backgroundColor: COLORS.cardAlt,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    marginBottom: 14,
  },
  numBadgeWrap: { width: 30, alignItems: 'center', paddingTop: 14 },
  numBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0,245,176,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  numBadgeText: { color: COLORS.primary, fontWeight: '800', fontSize: 13 },

  exerciseTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  exerciseInputBox: {
    flex: 1,
    height: 56,
    backgroundColor: COLORS.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  exerciseInput: { flex: 1, color: COLORS.text, fontSize: 15, fontWeight: '600' },
  trashBtn: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: '#101010',
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  cardioBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(0,245,176,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(0,245,176,0.30)',
    marginBottom: 10,
  },
  cardioBadgeText: {
    color: COLORS.primary,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },

  // COUNTERS
  counterLabel: {
    color: COLORS.subtext,
    fontSize: 10,
    marginBottom: 6,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  counterCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingHorizontal: 8,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
  },
  counterValue: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
    flex: 1,
    paddingHorizontal: 4,
  },
  counterBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterBtnText: { color: COLORS.text, fontSize: 18, fontWeight: '600', lineHeight: 20 },

  // SEARCH
  searchBox: {
    height: 64,
    backgroundColor: COLORS.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 22,
    gap: 12,
  },
  searchInput: { flex: 1, color: COLORS.text, fontSize: 16 },

  searchResultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    marginBottom: 8,
    gap: 8,
  },
  searchResultName: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  searchResultGroup: { color: COLORS.subtext, fontSize: 12, marginTop: 2 },

  // MUSCLE GRID
  muscleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
    marginBottom: 28,
  },
  muscleCard: {
    width: '48.5%',
    height: 76,
    backgroundColor: COLORS.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 12,
  },
  muscleName: { color: COLORS.text, fontSize: 16, fontWeight: '700' },

  // AI CARD
  aiCard: {
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.16)',
    borderStyle: 'dashed',
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 30,
  },
  aiIconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: 'rgba(90,70,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  aiTitle: { color: COLORS.text, fontSize: 20, fontWeight: '900', marginBottom: 4 },
  aiSub: { color: COLORS.subtext, fontSize: 14, lineHeight: 20 },

  // BOTTOM SHEET
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 12,
    paddingHorizontal: 18,
    paddingBottom: 32,
    borderWidth: 1,
    borderColor: '#1F1F22',
    maxHeight: '85%',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#27272A',
    marginBottom: 14,
  },
  sheetTitle: { color: COLORS.text, fontSize: 19, fontWeight: '900', textAlign: 'center' },
  sheetSub: {
    color: COLORS.subtext,
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 18,
    fontWeight: '600',
  },
  sheetItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#121214',
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#1F1F22',
  },
  sheetItemText: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
  sheetItemGroup: { color: COLORS.subtext, fontSize: 11, marginTop: 2 },
  cancelBtn: { paddingVertical: 14, alignItems: 'center', marginTop: 6 },
  cancelBtnText: { color: COLORS.subtext, fontSize: 14, fontWeight: '700' },
});
