import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Modal, Alert, RefreshControl } from 'react-native';
import SafeScreen from '../../components/SafeScreen';
import WorkoutHistory from '../../components/WorkoutHistory';
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { handleProGate } from '../../lib/proGate';


const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

const MUSCLE_GROUPS = [
  { id: 'chest', name: 'Peito', emoji: '💪', exercises: ['Supino Reto', 'Supino Inclinado', 'Crucifixo', 'Supino Declinado', 'Crossover', 'Flexão'] },
  { id: 'back', name: 'Costas', emoji: '🔙', exercises: ['Puxada Frontal', 'Remada Curvada', 'Remada Baixa', 'Pulldown', 'Barra Fixa', 'Remada Unilateral'] },
  { id: 'shoulders', name: 'Ombros', emoji: '🏔', exercises: ['Desenvolvimento', 'Elevação Lateral', 'Elevação Frontal', 'Face Pull', 'Arnold Press', 'Encolhimento'] },
  { id: 'biceps', name: 'Bíceps', emoji: '💪', exercises: ['Rosca Direta', 'Rosca Alternada', 'Rosca Martelo', 'Rosca Scott', 'Rosca Concentrada', 'Rosca 21'] },
  { id: 'triceps', name: 'Tríceps', emoji: '🦾', exercises: ['Tríceps Pulley', 'Tríceps Testa', 'Tríceps Francês', 'Mergulho', 'Kickback', 'Tríceps Corda'] },
  { id: 'legs', name: 'Pernas', emoji: '🦵', exercises: ['Agachamento', 'Leg Press', 'Extensora', 'Flexora', 'Stiff', 'Búlgaro', 'Cadeira Abdutora'] },
  { id: 'glutes', name: 'Glúteos', emoji: '🍑', exercises: ['Hip Thrust', 'Elevação Pélvica', 'Agachamento Sumô', 'Abdução', 'Glúteo no Cabo', 'Passada'] },
  { id: 'abs', name: 'Abdômen', emoji: '🎯', exercises: ['Abdominal Crunch', 'Prancha', 'Elevação de Pernas', 'Russian Twist', 'Abdominal Infra', 'Bicicleta'] },
  { id: 'calves', name: 'Panturrilha', emoji: '🦶', exercises: ['Panturrilha em Pé', 'Panturrilha Sentado', 'Panturrilha no Leg Press', 'Panturrilha Unilateral'] },
];

interface Exercise {
  exercise_id: string;
  name: string;
  sets: number;
  reps: number;
  weight: number;
  rest_seconds: number;
}

interface Workout {
  workout_id: string;
  name: string;
  exercises: Exercise[];
  created_at: string;
}

export default function WorkoutsScreen() {
  const router = useRouter();
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [historyKey, setHistoryKey] = useState(0);
  const [newWorkout, setNewWorkout] = useState({ name: '', exercises: [] as Exercise[] });
  const [exerciseInput, setExerciseInput] = useState({ name: '', sets: '3', reps: '12', weight: '0', rest: '60' });
  const [selectedMuscle, setSelectedMuscle] = useState<string | null>(null);
  // AI generation state
  const [aiGoal, setAiGoal] = useState('hypertrophy');
  const [aiEquipment, setAiEquipment] = useState<string[]>(['dumbbells']);
  const [aiLoading, setAiLoading] = useState(false);

  const fetchWorkouts = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/workouts`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (res.ok) setWorkouts(await res.json());
    } catch (e) { console.log(e); }
  };

  useEffect(() => { fetchWorkouts(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchWorkouts();
    setRefreshing(false);
  }, []);

  const addExercise = () => {
    if (!exerciseInput.name.trim()) return;
    const ex: Exercise = {
      exercise_id: Math.random().toString(36).substring(7),
      name: exerciseInput.name,
      sets: parseInt(exerciseInput.sets) || 3,
      reps: parseInt(exerciseInput.reps) || 12,
      weight: parseFloat(exerciseInput.weight) || 0,
      rest_seconds: parseInt(exerciseInput.rest) || 60,
    };
    setNewWorkout({ ...newWorkout, exercises: [...newWorkout.exercises, ex] });
    setExerciseInput({ name: '', sets: '3', reps: '12', weight: '0', rest: '60' });
  };

  const saveWorkout = async () => {
    if (!newWorkout.name.trim() || newWorkout.exercises.length === 0) {
      Alert.alert('Erro', 'Adicione nome e pelo menos um exercício');
      return;
    }
    try {
      const token = await AsyncStorage.getItem('session_token');
      const url = editingId
        ? `${BACKEND_URL}/api/workouts/${editingId}`
        : `${BACKEND_URL}/api/workouts`;
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(newWorkout),
      });
      if (res.ok) {
        setShowCreate(false);
        setEditingId(null);
        setNewWorkout({ name: '', exercises: [] });
        fetchWorkouts();
      } else if (res.status === 403) {
        const j = await res.json().catch(() => ({}));
        if (j.detail === 'WORKOUT_LIMIT_REACHED') {
          Alert.alert('Limite atingido', 'Usuários Free podem ter no máximo 3 treinos. Faça upgrade para Pro!', [
            { text: 'Cancelar' },
            { text: 'Ver Pro', onPress: () => router.push('/paywall') },
          ]);
        }
      }
    } catch (e) { console.log(e); }
  };

  const openEditWorkout = (w: Workout) => {
    setEditingId(w.workout_id);
    setNewWorkout({
      name: w.name,
      exercises: w.exercises.map((ex) => ({ ...ex })),
    });
    setSelectedMuscle(null);
    setShowCreate(true);
  };

  const updateExerciseField = (idx: number, field: 'sets' | 'reps' | 'weight', value: string) => {
    const num = field === 'weight' ? parseFloat(value) || 0 : parseInt(value) || 0;
    const updated = [...newWorkout.exercises];
    updated[idx] = { ...updated[idx], [field]: num };
    setNewWorkout({ ...newWorkout, exercises: updated });
  };

  const generateAIWorkout = async () => {
    setAiLoading(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/ai/generate-workout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ goal: aiGoal, equipment: aiEquipment, duration_minutes: 45, experience_level: 'intermediate' }),
      });
      if (res.ok) {
        const data = await res.json();
        const exercises = (data.exercises || []).map((ex: any, i: number) => ({
          exercise_id: `ai_${i}`,
          name: ex.name,
          sets: ex.sets || 3,
          reps: ex.reps || 12,
          weight: ex.weight || 0,
          rest_seconds: ex.rest_seconds || 60,
        }));
        setNewWorkout({ name: data.name || 'Treino IA', exercises });
        setShowAI(false);
        setShowCreate(true);
      } else if (await handleProGate(res, router)) {
        setShowAI(false);
      } else {
        Alert.alert('Erro', 'Falha ao gerar treino com IA');
      }
    } catch (e) {
      Alert.alert('Erro', 'Falha na conexão');
    }
    setAiLoading(false);
  };

  const deleteWorkout = async (id: string) => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/workouts/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` },
      });
      fetchWorkouts();
    } catch (e) { console.log(e); }
  };

  const quickAddExercise = (name: string) => {
    const ex: Exercise = {
      exercise_id: Math.random().toString(36).substring(7),
      name,
      sets: 3,
      reps: 12,
      weight: 0,
      rest_seconds: 60,
    };
    setNewWorkout({ ...newWorkout, exercises: [...newWorkout.exercises, ex] });
  };

  const equipmentOptions = ['dumbbells', 'barbell', 'machines', 'bodyweight', 'cables', 'kettlebell'];

  return (
    <SafeScreen title="Treinos" headerRight={
      <View style={styles.headerActions}>
        <TouchableOpacity testID="ai-workout-btn" style={styles.aiBtn} onPress={() => setShowAI(true)}>
          <Ionicons name="sparkles" size={18} color="#000" />
        </TouchableOpacity>
        <TouchableOpacity testID="create-workout-btn" style={styles.addBtn} onPress={() => setShowCreate(true)}>
          <Ionicons name="add" size={22} color="#000" />
        </TouchableOpacity>
      </View>
    }>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}
      >

        {workouts.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="barbell-outline" size={48} color="#27272A" />
            <Text style={styles.emptyText}>Nenhum treino criado</Text>
            <Text style={styles.emptySubtext}>Crie um treino ou use a IA para gerar</Text>
          </View>
        ) : (
          workouts.map((w) => (
            <View key={w.workout_id} style={styles.workoutCard}>
              <View style={styles.workoutHeader}>
                <Text style={styles.workoutName}>{w.name}</Text>
                <View style={styles.workoutHeaderActions}>
                  <TouchableOpacity testID={`edit-workout-${w.workout_id}`} onPress={() => openEditWorkout(w)} style={styles.editIconBtn}>
                    <Ionicons name="create-outline" size={18} color="#A1A1AA" />
                  </TouchableOpacity>
                  <TouchableOpacity testID={`delete-workout-${w.workout_id}`} onPress={() =>
                    Alert.alert('Excluir treino?', `${w.name} será removido.`, [
                      { text: 'Cancelar' },
                      { text: 'Excluir', style: 'destructive', onPress: () => deleteWorkout(w.workout_id) },
                    ])
                  } style={styles.editIconBtn}>
                    <Ionicons name="trash-outline" size={18} color="#71717A" />
                  </TouchableOpacity>
                </View>
              </View>
              <Text style={styles.exerciseCount}>{w.exercises.length} exercícios</Text>
              {w.exercises.slice(0, 3).map((ex, i) => (
                <Text key={i} style={styles.exercisePreview}>• {ex.name} — {ex.sets}x{ex.reps}</Text>
              ))}
              {w.exercises.length > 3 && <Text style={styles.moreText}>+{w.exercises.length - 3} mais</Text>}
              <TouchableOpacity
                testID={`start-workout-${w.workout_id}`}
                style={styles.startWorkoutBtn}
                onPress={() => router.push({ pathname: '/workout-execution', params: { workout: JSON.stringify(w) } })}
              >
                <Ionicons name="play" size={16} color="#000" />
                <Text style={styles.startWorkoutText}>Iniciar Treino</Text>
              </TouchableOpacity>
            </View>
          ))
        )}

        {/* Workout History — completed sessions */}
        <WorkoutHistory refreshKey={historyKey} />
      </ScrollView>

      {/* Create/Edit Workout Modal */}
      <Modal visible={showCreate} animationType="slide" presentationStyle="pageSheet">
        <SafeScreen includeBottom>
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => { setShowCreate(false); setSelectedMuscle(null); setEditingId(null); setNewWorkout({ name: '', exercises: [] }); }}>
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>
              <Text style={styles.modalTitle}>{editingId ? 'Editar Treino' : 'Novo Treino'}</Text>
              <TouchableOpacity testID="save-workout-btn" onPress={saveWorkout}>
                <Text style={styles.saveText}>Salvar</Text>
              </TouchableOpacity>
            </View>

            <TextInput
              testID="workout-name-input"
              style={styles.input}
              placeholder="Nome do treino"
              placeholderTextColor="#71717A"
              value={newWorkout.name}
              onChangeText={(t) => setNewWorkout({ ...newWorkout, name: t })}
            />

            {/* Added exercises list with INLINE editing */}
            {newWorkout.exercises.length > 0 && (
              <>
                <Text style={styles.sectionLabel}>Exercícios ({newWorkout.exercises.length})</Text>
                {newWorkout.exercises.map((ex, i) => (
                  <View key={i} style={styles.exerciseEditCard}>
                    <View style={styles.exerciseEditTop}>
                      <Text style={styles.exerciseItemName} numberOfLines={1}>{ex.name}</Text>
                      <TouchableOpacity testID={`remove-ex-${i}`} onPress={() => {
                        setNewWorkout({ ...newWorkout, exercises: newWorkout.exercises.filter((_, idx) => idx !== i) });
                      }}>
                        <Ionicons name="close-circle" size={20} color="#71717A" />
                      </TouchableOpacity>
                    </View>
                    <View style={styles.exEditRow}>
                      <View style={styles.exEditField}>
                        <Text style={styles.exEditLabel}>Séries</Text>
                        <TextInput
                          testID={`ex-sets-${i}`}
                          style={styles.exEditInput}
                          keyboardType="numeric"
                          value={String(ex.sets)}
                          onChangeText={(t) => updateExerciseField(i, 'sets', t)}
                          selectTextOnFocus
                        />
                      </View>
                      <View style={styles.exEditField}>
                        <Text style={styles.exEditLabel}>Reps</Text>
                        <TextInput
                          testID={`ex-reps-${i}`}
                          style={styles.exEditInput}
                          keyboardType="numeric"
                          value={String(ex.reps)}
                          onChangeText={(t) => updateExerciseField(i, 'reps', t)}
                          selectTextOnFocus
                        />
                      </View>
                      <View style={styles.exEditField}>
                        <Text style={styles.exEditLabel}>Peso (kg)</Text>
                        <TextInput
                          testID={`ex-weight-${i}`}
                          style={styles.exEditInput}
                          keyboardType="numeric"
                          value={String(ex.weight)}
                          onChangeText={(t) => updateExerciseField(i, 'weight', t)}
                          selectTextOnFocus
                        />
                      </View>
                    </View>
                  </View>
                ))}
              </>
            )}

            {/* Muscle Group Selector */}
            <Text style={styles.sectionLabel}>Adicionar por Músculo</Text>
            {!selectedMuscle ? (
              <View style={styles.muscleGrid}>
                {MUSCLE_GROUPS.map((mg) => (
                  <TouchableOpacity key={mg.id} testID={`muscle-${mg.id}`} style={styles.musclePill} onPress={() => setSelectedMuscle(mg.id)}>
                    <Text style={styles.muscleEmoji}>{mg.emoji}</Text>
                    <Text style={styles.muscleName}>{mg.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <View>
                <TouchableOpacity style={styles.backMuscleBtn} onPress={() => setSelectedMuscle(null)}>
                  <Ionicons name="chevron-back" size={16} color="#A1A1AA" />
                  <Text style={styles.backMuscleText}>{MUSCLE_GROUPS.find(m => m.id === selectedMuscle)?.name}</Text>
                </TouchableOpacity>
                {MUSCLE_GROUPS.find(m => m.id === selectedMuscle)?.exercises.map((exName, i) => (
                  <TouchableOpacity key={i} testID={`quick-add-${i}`} style={styles.quickAddRow} onPress={() => quickAddExercise(exName)}>
                    <Text style={styles.quickAddName}>{exName}</Text>
                    <Ionicons name="add-circle-outline" size={20} color="#FFF" />
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Manual Add Section */}
            <View style={styles.addExerciseSection}>
              <Text style={styles.sectionLabel}>Adicionar Manual</Text>
              <TextInput
                testID="exercise-name-input"
                style={styles.input}
                placeholder="Nome do exercício"
                placeholderTextColor="#71717A"
                value={exerciseInput.name}
                onChangeText={(t) => setExerciseInput({ ...exerciseInput, name: t })}
              />
              <View style={styles.exerciseRow}>
                <TextInput style={[styles.input, styles.smallInput]} placeholder="Séries" placeholderTextColor="#71717A" keyboardType="numeric" value={exerciseInput.sets} onChangeText={(t) => setExerciseInput({ ...exerciseInput, sets: t })} />
                <TextInput style={[styles.input, styles.smallInput]} placeholder="Reps" placeholderTextColor="#71717A" keyboardType="numeric" value={exerciseInput.reps} onChangeText={(t) => setExerciseInput({ ...exerciseInput, reps: t })} />
                <TextInput style={[styles.input, styles.smallInput]} placeholder="Peso(kg)" placeholderTextColor="#71717A" keyboardType="numeric" value={exerciseInput.weight} onChangeText={(t) => setExerciseInput({ ...exerciseInput, weight: t })} />
              </View>
              <TouchableOpacity testID="add-exercise-btn" style={styles.addExerciseBtn} onPress={addExercise}>
                <Ionicons name="add" size={18} color="#000" />
                <Text style={styles.addExerciseBtnText}>Adicionar</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </SafeScreen>
      </Modal>

      {/* AI Generation Modal */}
      <Modal visible={showAI} animationType="slide" presentationStyle="pageSheet">
        <SafeScreen includeBottom>
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setShowAI(false)}>
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>
              <Text style={styles.modalTitle}>Gerar com IA</Text>
              <View style={{ width: 24 }} />
            </View>

            <Text style={styles.sectionLabel}>Objetivo</Text>
            <View style={styles.optionsRow}>
              {['hypertrophy', 'weight_loss', 'strength'].map((g) => (
                <TouchableOpacity key={g} style={[styles.optionPill, aiGoal === g && styles.optionPillActive]} onPress={() => setAiGoal(g)}>
                  <Text style={[styles.optionText, aiGoal === g && styles.optionTextActive]}>
                    {g === 'hypertrophy' ? 'Hipertrofia' : g === 'weight_loss' ? 'Emagrecer' : 'Força'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.sectionLabel}>Equipamentos</Text>
            <View style={styles.optionsWrap}>
              {equipmentOptions.map((eq) => (
                <TouchableOpacity key={eq} style={[styles.optionPill, aiEquipment.includes(eq) && styles.optionPillActive]} onPress={() => {
                  setAiEquipment(aiEquipment.includes(eq) ? aiEquipment.filter(e => e !== eq) : [...aiEquipment, eq]);
                }}>
                  <Text style={[styles.optionText, aiEquipment.includes(eq) && styles.optionTextActive]}>{eq}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity testID="generate-ai-workout-btn" style={[styles.generateBtn, aiLoading && { opacity: 0.5 }]} onPress={generateAIWorkout} disabled={aiLoading}>
              <Ionicons name="sparkles" size={20} color="#000" />
              <Text style={styles.generateBtnText}>{aiLoading ? 'Gerando...' : 'Gerar Treino'}</Text>
            </TouchableOpacity>
          </ScrollView>
        </SafeScreen>
      </Modal>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  scroll: { flex: 1 },
  scrollContent: { padding: 24, paddingBottom: 100 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  title: { fontSize: 28, fontWeight: '900', color: '#FFFFFF', letterSpacing: -0.5 },
  headerActions: { flexDirection: 'row', gap: 8 },
  aiBtn: { backgroundColor: '#FFFFFF', borderRadius: 20, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  addBtn: { backgroundColor: '#FFFFFF', borderRadius: 20, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', paddingVertical: 60, gap: 12 },
  emptyText: { fontSize: 16, color: '#A1A1AA', fontWeight: '600' },
  emptySubtext: { fontSize: 14, color: '#71717A' },
  workoutCard: { backgroundColor: '#0A0A0A', borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: '#27272A' },
  workoutHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  workoutHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  editIconBtn: { padding: 4 },
  workoutName: { fontSize: 18, fontWeight: '700', color: '#FFFFFF', flex: 1, marginRight: 8 },
  exerciseCount: { fontSize: 12, color: '#71717A', marginTop: 4, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  exercisePreview: { fontSize: 14, color: '#A1A1AA', paddingVertical: 2 },
  moreText: { fontSize: 12, color: '#71717A', marginTop: 4 },
  startWorkoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#FFFFFF', borderRadius: 10, paddingVertical: 10, marginTop: 12 },
  startWorkoutText: { fontSize: 13, fontWeight: '700', color: '#000000' },
  modalContainer: { flex: 1, backgroundColor: '#000000' },
  modalScroll: { flex: 1 },
  modalContent: { padding: 24 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#FFFFFF' },
  saveText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  input: { backgroundColor: '#0A0A0A', borderRadius: 12, padding: 14, fontSize: 16, color: '#FFFFFF', borderWidth: 1, borderColor: '#27272A', marginBottom: 12 },
  smallInput: { flex: 1 },
  sectionLabel: { fontSize: 14, fontWeight: '600', color: '#A1A1AA', marginBottom: 12, marginTop: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  exerciseItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#121212', borderRadius: 10, padding: 12, marginBottom: 8 },
  exerciseItemName: { fontSize: 14, fontWeight: '600', color: '#FFFFFF', flex: 1 },
  exerciseItemDetail: { fontSize: 12, color: '#71717A' },
  // Inline edit cards for exercises in modal
  exerciseEditCard: { backgroundColor: '#121212', borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: '#27272A' },
  exerciseEditTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  exEditRow: { flexDirection: 'row', gap: 8 },
  exEditField: { flex: 1 },
  exEditLabel: { fontSize: 9, color: '#71717A', fontWeight: '700', marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.4 },
  exEditInput: { backgroundColor: '#0A0A0A', borderRadius: 8, paddingVertical: 10, paddingHorizontal: 10, color: '#FFF', fontSize: 14, fontWeight: '700', textAlign: 'center', borderWidth: 1, borderColor: '#27272A' },
  addExerciseSection: { marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#27272A' },
  exerciseRow: { flexDirection: 'row', gap: 8 },
  addExerciseBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#FFFFFF', borderRadius: 10, paddingVertical: 12, marginTop: 4 },
  addExerciseBtnText: { fontSize: 14, fontWeight: '700', color: '#000000' },
  optionsRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  optionsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 24 },
  optionPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A' },
  optionPillActive: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  optionText: { fontSize: 13, color: '#A1A1AA', fontWeight: '500' },
  optionTextActive: { color: '#000000', fontWeight: '700' },
  generateBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FFFFFF', borderRadius: 50, paddingVertical: 16 },
  generateBtnText: { fontSize: 16, fontWeight: '700', color: '#000000' },
  muscleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  musclePill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: '#121212', borderWidth: 1, borderColor: '#27272A' },
  muscleEmoji: { fontSize: 16 },
  muscleName: { fontSize: 13, color: '#FFFFFF', fontWeight: '500' },
  backMuscleBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 12 },
  backMuscleText: { fontSize: 14, color: '#A1A1AA', fontWeight: '600' },
  quickAddRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#121212', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 6, borderWidth: 1, borderColor: '#27272A' },
  quickAddName: { fontSize: 14, color: '#FFFFFF', fontWeight: '500' },
});
