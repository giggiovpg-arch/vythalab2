import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Modal, Alert, RefreshControl } from 'react-native';
import SafeScreen from '../../components/SafeScreen';
import WorkoutHistory from '../../components/WorkoutHistory';
import { ListSkeleton } from '../../components/Skeleton';
import { useState, useEffect, useCallback } from 'react';
import { useRouter, useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { handleProGate } from '../../lib/proGate';
import { haptic } from '../../lib/haptic';
import { useTheme } from '../../context/ThemeContext';


const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

const MUSCLE_GROUPS = [
  {
    id: 'chest',
    name: 'Peito',
    emoji: '💪',
    exercises: [
      'Supino Reto (Barra)', 'Supino Reto (Halter)', 'Supino Inclinado (Barra)', 'Supino Inclinado (Halter)',
      'Supino Declinado (Barra)', 'Supino Declinado (Halter)', 'Supino na Máquina', 'Supino Smith',
      'Crucifixo Reto (Halter)', 'Crucifixo Inclinado (Halter)', 'Crucifixo Declinado', 'Peck Deck (Voador)',
      'Crossover Alto', 'Crossover Médio', 'Crossover Baixo', 'Pullover (Halter)', 'Pullover na Polia',
      'Flexão de Braço', 'Flexão Inclinada', 'Flexão Declinada', 'Flexão Diamante', 'Flexão Espartana',
      'Mergulho nas Paralelas (peito)', 'Mergulho no Banco',
    ],
  },
  {
    id: 'back',
    name: 'Costas',
    emoji: '🔙',
    exercises: [
      'Puxada Frontal (Pegada Aberta)', 'Puxada Frontal (Pegada Fechada)', 'Puxada Frontal (Pegada Neutra)',
      'Puxada Atrás', 'Pulldown na Polia', 'Pulldown Unilateral',
      'Remada Curvada (Barra)', 'Remada Curvada (Halter)', 'Remada Curvada Smith', 'Remada Pendlay',
      'Remada T-Bar', 'Remada Cavalinho', 'Remada Yates',
      'Remada Baixa (Cabo)', 'Remada Baixa Triângulo', 'Remada Unilateral (Halter)', 'Remada Serrote',
      'Barra Fixa (Pronada)', 'Barra Fixa (Supinada)', 'Barra Fixa (Neutra)', 'Barra Australiana',
      'Levantamento Terra Convencional', 'Levantamento Terra Sumô', 'Levantamento Terra Romeno',
      'Good Morning', 'Hiperextensão (Banco Romano)', 'Pullover na Máquina', 'Face Pull',
    ],
  },
  {
    id: 'shoulders',
    name: 'Ombros',
    emoji: '🏔️',
    exercises: [
      'Desenvolvimento Militar (Barra)', 'Desenvolvimento (Halter)', 'Desenvolvimento na Máquina',
      'Desenvolvimento Smith', 'Arnold Press', 'Push Press', 'Handstand Push-Up',
      'Elevação Lateral (Halter)', 'Elevação Lateral na Polia', 'Elevação Lateral na Máquina',
      'Elevação Frontal (Halter)', 'Elevação Frontal (Barra)', 'Elevação Frontal (Anilha)',
      'Elevação Posterior (Halter)', 'Elevação Posterior na Polia', 'Crucifixo Inverso', 'Pec Deck Inverso',
      'Face Pull', 'Remada Alta (Barra)', 'Remada Alta (Halter)', 'Cuban Press',
    ],
  },
  {
    id: 'traps',
    name: 'Trapézio',
    emoji: '⛰️',
    exercises: [
      'Encolhimento (Barra)', 'Encolhimento (Halter)', 'Encolhimento Smith', 'Encolhimento na Polia',
      'Remada Alta', 'Farmer\'s Walk', 'Shrug Inclinado', 'Rack Pull',
    ],
  },
  {
    id: 'biceps',
    name: 'Bíceps',
    emoji: '💪',
    exercises: [
      'Rosca Direta (Barra)', 'Rosca Direta (Barra W)', 'Rosca Alternada (Halter)', 'Rosca Simultânea',
      'Rosca Martelo', 'Rosca Martelo na Corda', 'Rosca Concentrada', 'Rosca Spider',
      'Rosca Scott (Barra)', 'Rosca Scott (Halter)', 'Rosca Scott na Máquina', 'Rosca 21',
      'Rosca Inversa', 'Rosca Inclinada (Halter)', 'Rosca na Polia (Reta)', 'Rosca na Polia (Corda)',
      'Rosca Bayesian', 'Rosca Drag', 'Chin-Up',
    ],
  },
  {
    id: 'triceps',
    name: 'Tríceps',
    emoji: '🦾',
    exercises: [
      'Tríceps Pulley (Corda)', 'Tríceps Pulley (Barra)', 'Tríceps Pulley (V)', 'Tríceps Pulley Inverso',
      'Tríceps Testa (Barra)', 'Tríceps Testa (Halter)', 'Tríceps Testa (EZ)',
      'Tríceps Francês (Halter)', 'Tríceps Francês na Polia', 'Tríceps Overhead',
      'Tríceps Coice (Halter)', 'Tríceps Coice na Polia', 'Skull Crusher', 'JM Press',
      'Supino Fechado', 'Mergulho nas Paralelas', 'Mergulho no Banco', 'Diamond Push-Up',
      'Tríceps Unilateral na Polia', 'Tríceps Kickback',
    ],
  },
  {
    id: 'forearms',
    name: 'Antebraço',
    emoji: '🤜',
    exercises: [
      'Rosca de Punho', 'Rosca de Punho Inversa', 'Reverse Curl', 'Wrist Roller',
      'Farmer\'s Walk', 'Plate Pinch', 'Behind-the-Back Wrist Curl', 'Rosca Direta Pegada Pronada',
    ],
  },
  {
    id: 'legs',
    name: 'Pernas',
    emoji: '🦵',
    exercises: [
      'Agachamento Livre (Barra)', 'Agachamento Front', 'Agachamento Hack', 'Agachamento Smith',
      'Agachamento Búlgaro', 'Agachamento Sumô', 'Agachamento Goblet', 'Pistol Squat', 'Box Squat',
      'Leg Press 45º', 'Leg Press Horizontal',
      'Cadeira Extensora', 'Extensora Unilateral', 'Cadeira Flexora', 'Mesa Flexora', 'Flexora em Pé',
      'Stiff (Barra)', 'Stiff (Halter)', 'Levantamento Terra Romeno', 'Levantamento Terra Sumô',
      'Avanço (Halter)', 'Passada (Barra)', 'Passada Reversa', 'Step-Up',
      'Sissy Squat', 'Cadeira Adutora', 'Cadeira Abdutora', 'Glute Ham Raise', 'Wall Sit',
    ],
  },
  {
    id: 'glutes',
    name: 'Glúteos',
    emoji: '🍑',
    exercises: [
      'Hip Thrust (Barra)', 'Hip Thrust na Máquina', 'Hip Thrust Unilateral', 'Elevação Pélvica',
      'Glute Bridge', 'Glute Bridge Unilateral', 'Agachamento Sumô', 'Agachamento Búlgaro',
      'Cadeira Abdutora', 'Abdução em Pé na Polia', 'Glúteo na Máquina', 'Coice na Polia',
      'Kickback (Caneleira)', 'Passada Reversa', 'Step-Up', 'Stiff Unilateral',
      'Frog Pump', 'Romeno Unilateral', 'Hip Abduction com Banda',
    ],
  },
  {
    id: 'abs',
    name: 'Abdômen',
    emoji: '🎯',
    exercises: [
      'Abdominal Crunch', 'Abdominal Reto', 'Abdominal Infra', 'Abdominal Oblíquo', 'Sit-Up Declinado',
      'Prancha Frontal', 'Prancha Lateral', 'Prancha com Toques no Ombro',
      'Elevação de Pernas (Suspenso)', 'Elevação de Pernas (Banco)', 'Hanging Knee Raise', 'Toes-to-Bar',
      'Russian Twist', 'Bicicleta no Ar', 'V-Up', 'Hollow Hold', 'Dead Bug', 'Bird Dog',
      'Mountain Climber', 'Ab Wheel (Roda Abdominal)', 'Cable Crunch', 'Pallof Press', 'Dragon Flag',
    ],
  },
  {
    id: 'calves',
    name: 'Panturrilha',
    emoji: '🦶',
    exercises: [
      'Panturrilha em Pé (Máquina)', 'Panturrilha em Pé (Smith)', 'Panturrilha Sentado',
      'Panturrilha no Leg Press', 'Panturrilha Unilateral (Halter)', 'Donkey Calf Raise',
      'Burrinho na Escada', 'Jump Rope (Corda)', 'Calf Raise Caseiro',
    ],
  },
  {
    id: 'cardio',
    name: 'Cardio',
    emoji: '🏃',
    exercises: [
      'Esteira (Caminhada)', 'Esteira (Corrida)', 'Bicicleta Ergométrica', 'Elíptico',
      'Escada (Stair Master)', 'Remo Ergômetro', 'Burpee', 'Polichinelo', 'Pular Corda',
      'Sprint', 'HIIT (Intervalado)', 'Mountain Climber', 'Battle Rope',
    ],
  },
];

const FOCUS_OPTIONS = [
  { id: 'upper', label: 'Membros Superiores', emoji: '💪' },
  { id: 'lower', label: 'Membros Inferiores', emoji: '🦵' },
  { id: 'full_body', label: 'Corpo Todo', emoji: '🔥' },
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
  const { theme } = useTheme();
  const cardTheme = { backgroundColor: theme.bgCard, borderColor: theme.borderColor };
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [historyKey, setHistoryKey] = useState(0);
  const [newWorkout, setNewWorkout] = useState({ name: '', exercises: [] as Exercise[] });
  const [exerciseInput, setExerciseInput] = useState({ name: '', sets: '3', reps: '12', weight: '0', rest: '60' });
  const [selectedMuscle, setSelectedMuscle] = useState<string | null>(null);
  // Exercise search & favorites (Pacote A)
  const [exerciseSearch, setExerciseSearch] = useState('');
  const [favorites, setFavorites] = useState<string[]>([]);
  // AI generation state
  const [aiGoal, setAiGoal] = useState('hypertrophy');
  const [aiFocus, setAiFocus] = useState<'upper' | 'lower' | 'full_body'>('full_body');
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
    setLoading(false);
  };

  useEffect(() => { fetchWorkouts(); }, []);

  // Refresh workouts list when returning from /novo-treino
  useFocusEffect(
    useCallback(() => {
      fetchWorkouts();
    }, []),
  );

  // Load favorites once
  useEffect(() => {
    (async () => {
      try {
        const token = await AsyncStorage.getItem('session_token');
        const r = await fetch(`${BACKEND_URL}/api/users/favorites`, { headers: { Authorization: `Bearer ${token}` } });
        if (r.ok) {
          const j = await r.json();
          setFavorites(j.favorites || []);
        }
      } catch {}
    })();
  }, []);

  const toggleFavorite = async (name: string) => {
    haptic.light();
    // Optimistic update
    setFavorites((prev) => prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]);
    try {
      const token = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/users/favorites/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ exercise_name: name }),
      });
    } catch {}
  };

  // Build flat search results across all muscle groups
  const searchResults = exerciseSearch.trim().length >= 2
    ? MUSCLE_GROUPS.flatMap((mg) =>
        mg.exercises
          .filter((ex) => ex.toLowerCase().includes(exerciseSearch.toLowerCase().trim()))
          .map((ex) => ({ name: ex, group: mg.name, emoji: mg.emoji }))
      ).slice(0, 30)
    : [];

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
    haptic.light();
    router.push({ pathname: '/novo-treino', params: { id: w.workout_id } });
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
        body: JSON.stringify({ goal: aiGoal, focus: aiFocus, equipment: aiEquipment, duration_minutes: 45, experience_level: 'intermediate' }),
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
        <TouchableOpacity testID="templates-btn" style={styles.templatesBtn} onPress={() => { haptic.light(); router.push('/templates'); }}>
          <Ionicons name="library" size={16} color="#FFF" />
        </TouchableOpacity>
        <TouchableOpacity testID="ai-workout-btn" style={[styles.aiBtn, { backgroundColor: theme.accent }]} onPress={() => { haptic.light(); setShowAI(true); }}>
          <Ionicons name="sparkles" size={18} color="#000" />
        </TouchableOpacity>
        <TouchableOpacity testID="create-workout-btn" style={[styles.addBtn, { backgroundColor: theme.accent }]} onPress={() => { haptic.light(); router.push('/novo-treino'); }}>
          <Ionicons name="add" size={22} color="#000" />
        </TouchableOpacity>
      </View>
    }>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}
      >

        {loading ? (
          <View style={{ marginTop: 8 }}>
            <ListSkeleton rows={3} height={120} />
          </View>
        ) : workouts.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="barbell-outline" size={48} color="#27272A" />
            <Text style={styles.emptyText}>Nenhum treino criado</Text>
            <Text style={styles.emptySubtext}>Crie um treino ou use a IA para gerar</Text>
          </View>
        ) : (
          workouts.map((w) => (
            <View key={w.workout_id} style={[styles.workoutCard, cardTheme]}>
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

            {/* Muscle Group Selector + Search + Favorites */}
            <Text style={styles.sectionLabel}>Adicionar por Músculo</Text>

            {/* Search bar (always visible) */}
            <View style={styles.searchRow}>
              <Ionicons name="search" size={16} color="#71717A" style={{ marginLeft: 12 }} />
              <TextInput
                testID="exercise-search-input"
                style={styles.searchInput}
                placeholder="Buscar exercício (ex: supino, agacha...)"
                placeholderTextColor="#52525B"
                value={exerciseSearch}
                onChangeText={(t) => { setExerciseSearch(t); if (t.trim()) setSelectedMuscle(null); }}
              />
              {exerciseSearch.length > 0 && (
                <TouchableOpacity testID="clear-search-btn" onPress={() => setExerciseSearch('')} style={{ paddingHorizontal: 10 }}>
                  <Ionicons name="close-circle" size={16} color="#71717A" />
                </TouchableOpacity>
              )}
            </View>

            {/* Search results take priority */}
            {exerciseSearch.trim().length >= 2 ? (
              <View>
                {searchResults.length === 0 ? (
                  <View style={styles.empty}>
                    <Ionicons name="search-outline" size={28} color="#27272A" />
                    <Text style={styles.emptyText}>Nenhum exercício encontrado</Text>
                    <Text style={styles.emptySubtext}>Tente outro termo ou adicione manualmente</Text>
                  </View>
                ) : (
                  <>
                    <Text style={styles.searchHeader}>{searchResults.length} resultado{searchResults.length !== 1 ? 's' : ''}</Text>
                    {searchResults.map((r, i) => (
                      <View key={`${r.name}-${i}`} style={styles.quickAddRow}>
                        <TouchableOpacity testID={`fav-toggle-${i}`} onPress={() => toggleFavorite(r.name)} style={{ marginRight: 6 }}>
                          <Ionicons
                            name={favorites.includes(r.name) ? 'star' : 'star-outline'}
                            size={18}
                            color={favorites.includes(r.name) ? '#FBBF24' : '#52525B'}
                          />
                        </TouchableOpacity>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.quickAddName}>{r.name}</Text>
                          <Text style={styles.quickAddGroup}>{r.emoji} {r.group}</Text>
                        </View>
                        <TouchableOpacity testID={`search-add-${i}`} onPress={() => quickAddExercise(r.name)}>
                          <Ionicons name="add-circle-outline" size={22} color="#FFF" />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </>
                )}
              </View>
            ) : !selectedMuscle ? (
              <View style={styles.muscleGrid}>
                {/* Favorites virtual pill */}
                {favorites.length > 0 && (
                  <TouchableOpacity testID="muscle-favorites" style={[styles.musclePill, styles.musclePillFav]} onPress={() => setSelectedMuscle('__favorites__')}>
                    <Text style={styles.muscleEmoji}>⭐</Text>
                    <Text style={[styles.muscleName, { color: '#FBBF24' }]}>Favoritos ({favorites.length})</Text>
                  </TouchableOpacity>
                )}
                {MUSCLE_GROUPS.map((mg) => (
                  <TouchableOpacity key={mg.id} testID={`muscle-${mg.id}`} style={styles.musclePill} onPress={() => setSelectedMuscle(mg.id)}>
                    <Text style={styles.muscleEmoji}>{mg.emoji}</Text>
                    <Text style={styles.muscleName}>{mg.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : selectedMuscle === '__favorites__' ? (
              <View>
                <TouchableOpacity style={styles.backMuscleBtn} onPress={() => setSelectedMuscle(null)}>
                  <Ionicons name="chevron-back" size={16} color="#A1A1AA" />
                  <Text style={styles.backMuscleText}>⭐ Favoritos</Text>
                </TouchableOpacity>
                {favorites.length === 0 ? (
                  <View style={styles.empty}>
                    <Ionicons name="star-outline" size={28} color="#27272A" />
                    <Text style={styles.emptyText}>Sem favoritos ainda</Text>
                    <Text style={styles.emptySubtext}>Toque na ⭐ ao lado de qualquer exercício para favoritar</Text>
                  </View>
                ) : (
                  favorites.map((exName, i) => (
                    <View key={i} style={styles.quickAddRow}>
                      <TouchableOpacity onPress={() => toggleFavorite(exName)} style={{ marginRight: 6 }}>
                        <Ionicons name="star" size={18} color="#FBBF24" />
                      </TouchableOpacity>
                      <Text style={[styles.quickAddName, { flex: 1 }]}>{exName}</Text>
                      <TouchableOpacity testID={`fav-add-${i}`} onPress={() => quickAddExercise(exName)}>
                        <Ionicons name="add-circle-outline" size={22} color="#FFF" />
                      </TouchableOpacity>
                    </View>
                  ))
                )}
              </View>
            ) : (
              <View>
                <TouchableOpacity style={styles.backMuscleBtn} onPress={() => setSelectedMuscle(null)}>
                  <Ionicons name="chevron-back" size={16} color="#A1A1AA" />
                  <Text style={styles.backMuscleText}>{MUSCLE_GROUPS.find(m => m.id === selectedMuscle)?.name}</Text>
                </TouchableOpacity>
                {MUSCLE_GROUPS.find(m => m.id === selectedMuscle)?.exercises.map((exName, i) => (
                  <View key={i} style={styles.quickAddRow}>
                    <TouchableOpacity testID={`fav-mg-${i}`} onPress={() => toggleFavorite(exName)} style={{ marginRight: 6 }}>
                      <Ionicons
                        name={favorites.includes(exName) ? 'star' : 'star-outline'}
                        size={18}
                        color={favorites.includes(exName) ? '#FBBF24' : '#52525B'}
                      />
                    </TouchableOpacity>
                    <Text style={[styles.quickAddName, { flex: 1 }]}>{exName}</Text>
                    <TouchableOpacity testID={`quick-add-${i}`} onPress={() => quickAddExercise(exName)}>
                      <Ionicons name="add-circle-outline" size={22} color="#FFF" />
                    </TouchableOpacity>
                  </View>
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

            <Text style={styles.sectionLabel}>Foco</Text>
            <View style={styles.optionsWrap}>
              {FOCUS_OPTIONS.map((f) => (
                <TouchableOpacity
                  key={f.id}
                  testID={`focus-${f.id}`}
                  style={[styles.focusPill, aiFocus === f.id && styles.optionPillActive]}
                  onPress={() => setAiFocus(f.id as 'upper' | 'lower' | 'full_body')}
                >
                  <Text style={styles.focusEmoji}>{f.emoji}</Text>
                  <Text style={[styles.optionText, aiFocus === f.id && styles.optionTextActive]}>{f.label}</Text>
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

            <TouchableOpacity testID="generate-ai-workout-btn" style={[styles.generateBtn, { backgroundColor: theme.accent }, aiLoading && { opacity: 0.5 }]} onPress={generateAIWorkout} disabled={aiLoading}>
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
  templatesBtn: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A', alignItems: 'center', justifyContent: 'center' },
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
  focusPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A' },
  focusEmoji: { fontSize: 14 },
  optionPillActive: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  optionText: { fontSize: 13, color: '#A1A1AA', fontWeight: '500' },
  optionTextActive: { color: '#000000', fontWeight: '700' },
  generateBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FFFFFF', borderRadius: 50, paddingVertical: 16 },
  generateBtnText: { fontSize: 16, fontWeight: '700', color: '#000000' },
  muscleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  musclePill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: '#121212', borderWidth: 1, borderColor: '#27272A' },
  musclePillFav: { backgroundColor: '#1a1a0a', borderColor: 'rgba(251,191,36,0.4)' },
  muscleEmoji: { fontSize: 16 },
  muscleName: { fontSize: 13, color: '#FFFFFF', fontWeight: '500' },
  backMuscleBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 12 },
  backMuscleText: { fontSize: 14, color: '#A1A1AA', fontWeight: '600' },
  quickAddRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#121212', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, marginBottom: 6, borderWidth: 1, borderColor: '#27272A' },
  quickAddName: { fontSize: 14, color: '#FFFFFF', fontWeight: '500' },
  quickAddGroup: { fontSize: 11, color: '#71717A', marginTop: 2, fontWeight: '600' },
  searchRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#121212', borderRadius: 12, borderWidth: 1, borderColor: '#27272A', marginBottom: 12 },
  searchInput: { flex: 1, color: '#FFF', fontSize: 14, paddingHorizontal: 10, paddingVertical: 12, fontWeight: '500' },
  searchHeader: { color: '#71717A', fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 },
});
