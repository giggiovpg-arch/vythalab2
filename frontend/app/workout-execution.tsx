import { View, Text, StyleSheet, ScrollView, SafeAreaView, TouchableOpacity, Alert, Vibration } from 'react-native';
import { useState, useEffect, useRef } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface SetData {
  set_number: number;
  reps: number;
  weight: number;
  completed: boolean;
}

interface ExerciseData {
  exercise_name: string;
  sets: SetData[];
  target_sets: number;
  target_reps: number;
  target_weight: number;
  rest_seconds: number;
}

export default function WorkoutExecutionScreen() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const [exercises, setExercises] = useState<ExerciseData[]>([]);
  const [workoutName, setWorkoutName] = useState('');
  const [workoutId, setWorkoutId] = useState('');
  const [currentExIndex, setCurrentExIndex] = useState(0);
  const [timerActive, setTimerActive] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [totalTimerSeconds, setTotalTimerSeconds] = useState(60);
  const [startTime, setStartTime] = useState<number>(Date.now());
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    loadWorkout();
    setStartTime(Date.now());
  }, []);

  useEffect(() => {
    if (timerActive && timerSeconds > 0) {
      timerRef.current = setTimeout(() => {
        setTimerSeconds(timerSeconds - 1);
      }, 1000);
    } else if (timerActive && timerSeconds === 0) {
      setTimerActive(false);
      Vibration.vibrate([0, 500, 200, 500]);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [timerActive, timerSeconds]);

  const loadWorkout = async () => {
    try {
      const workoutData = params.workout ? JSON.parse(params.workout as string) : null;
      if (workoutData) {
        setWorkoutName(workoutData.name);
        setWorkoutId(workoutData.workout_id);
        const exs: ExerciseData[] = workoutData.exercises.map((ex: any) => ({
          exercise_name: ex.name,
          target_sets: ex.sets,
          target_reps: ex.reps,
          target_weight: ex.weight,
          rest_seconds: ex.rest_seconds || 60,
          sets: Array.from({ length: ex.sets }, (_, i) => ({
            set_number: i + 1,
            reps: ex.reps,
            weight: ex.weight,
            completed: false,
          })),
        }));
        setExercises(exs);
      }
    } catch (e) {
      console.log('Error loading workout:', e);
    }
  };

  const completeSet = (exIdx: number, setIdx: number) => {
    const updated = [...exercises];
    updated[exIdx].sets[setIdx].completed = !updated[exIdx].sets[setIdx].completed;
    setExercises(updated);
    if (updated[exIdx].sets[setIdx].completed) {
      startRestTimer(updated[exIdx].rest_seconds);
    }
  };

  const startRestTimer = (seconds: number) => {
    setTotalTimerSeconds(seconds);
    setTimerSeconds(seconds);
    setTimerActive(true);
  };

  const skipTimer = () => {
    setTimerActive(false);
    setTimerSeconds(0);
  };

  const totalVolume = exercises.reduce((sum, ex) => {
    return sum + ex.sets.filter(s => s.completed).reduce((setSum, s) => setSum + s.weight * s.reps, 0);
  }, 0);

  const completedSets = exercises.reduce((sum, ex) => sum + ex.sets.filter(s => s.completed).length, 0);
  const totalSets = exercises.reduce((sum, ex) => sum + ex.sets.length, 0);

  const finishWorkout = async () => {
    const durationMinutes = Math.round((Date.now() - startTime) / 60000);
    const sessionData = {
      workout_id: workoutId,
      workout_name: workoutName,
      exercises: exercises.map(ex => ({
        exercise_name: ex.exercise_name,
        sets: ex.sets,
      })),
      total_volume: totalVolume,
      duration_minutes: durationMinutes,
    };
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/workout-sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(sessionData),
      });
      if (res.ok) {
        Alert.alert(
          'Treino Concluído! 💪',
          `Volume: ${Math.round(totalVolume)}kg\nDuração: ${durationMinutes} min\nSéries: ${completedSets}/${totalSets}`,
          [{ text: 'OK', onPress: () => router.back() }]
        );
      }
    } catch (e) {
      Alert.alert('Erro', 'Falha ao salvar treino');
    }
  };

  const confirmFinish = () => {
    Alert.alert('Finalizar Treino?', 'Deseja salvar e finalizar este treino?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Finalizar', onPress: finishWorkout },
    ]);
  };

  const timerProgress = totalTimerSeconds > 0 ? (totalTimerSeconds - timerSeconds) / totalTimerSeconds : 0;

  return (
    <SafeAreaView style={styles.container}>
      {/* Timer Overlay */}
      {timerActive && (
        <View style={styles.timerOverlay}>
          <View style={styles.timerCard}>
            <Text style={styles.timerLabel}>DESCANSO</Text>
            <Text style={styles.timerValue}>{Math.floor(timerSeconds / 60)}:{(timerSeconds % 60).toString().padStart(2, '0')}</Text>
            <View style={styles.timerBarBg}>
              <View style={[styles.timerBarFill, { width: `${timerProgress * 100}%` }]} />
            </View>
            <TouchableOpacity testID="skip-timer-btn" style={styles.skipBtn} onPress={skipTimer}>
              <Text style={styles.skipBtnText}>Pular</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity testID="back-btn" onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{workoutName}</Text>
        <TouchableOpacity testID="finish-workout-btn" onPress={confirmFinish}>
          <Text style={styles.finishText}>Finalizar</Text>
        </TouchableOpacity>
      </View>

      {/* Stats Bar */}
      <View style={styles.statsBar}>
        <View style={styles.statItem}>
          <Text style={styles.statVal}>{Math.round(totalVolume)}kg</Text>
          <Text style={styles.statLbl}>Volume</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statVal}>{completedSets}/{totalSets}</Text>
          <Text style={styles.statLbl}>Séries</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statVal}>{Math.round((Date.now() - startTime) / 60000)}min</Text>
          <Text style={styles.statLbl}>Tempo</Text>
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {exercises.map((ex, exIdx) => (
          <View key={exIdx} style={styles.exerciseCard}>
            <Text style={styles.exerciseName}>{ex.exercise_name}</Text>
            <View style={styles.setHeaderRow}>
              <Text style={styles.setHeaderText}>SÉRIE</Text>
              <Text style={styles.setHeaderText}>REPS</Text>
              <Text style={styles.setHeaderText}>PESO</Text>
              <Text style={styles.setHeaderText}></Text>
            </View>
            {ex.sets.map((set, setIdx) => (
              <TouchableOpacity
                key={setIdx}
                testID={`set-${exIdx}-${setIdx}`}
                style={[styles.setRow, set.completed && styles.setRowCompleted]}
                onPress={() => completeSet(exIdx, setIdx)}
              >
                <Text style={[styles.setNum, set.completed && styles.setTextCompleted]}>{set.set_number}</Text>
                <Text style={[styles.setReps, set.completed && styles.setTextCompleted]}>{set.reps}</Text>
                <Text style={[styles.setWeight, set.completed && styles.setTextCompleted]}>{set.weight}kg</Text>
                <Ionicons name={set.completed ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={set.completed ? '#22C55E' : '#71717A'} />
              </TouchableOpacity>
            ))}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#27272A' },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#FFFFFF', flex: 1, textAlign: 'center', marginHorizontal: 12 },
  finishText: { fontSize: 14, fontWeight: '700', color: '#22C55E' },
  statsBar: { flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#27272A', gap: 12 },
  statItem: { flex: 1, alignItems: 'center' },
  statVal: { fontSize: 18, fontWeight: '800', color: '#FFFFFF' },
  statLbl: { fontSize: 10, color: '#71717A', textTransform: 'uppercase', marginTop: 2 },
  scroll: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 100 },
  exerciseCard: { marginBottom: 24 },
  exerciseName: { fontSize: 16, fontWeight: '700', color: '#FFFFFF', marginBottom: 12 },
  setHeaderRow: { flexDirection: 'row', paddingHorizontal: 12, marginBottom: 6 },
  setHeaderText: { flex: 1, fontSize: 10, color: '#71717A', textTransform: 'uppercase', fontWeight: '600' },
  setRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0A0A0A', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 14, marginBottom: 4, borderWidth: 1, borderColor: '#27272A' },
  setRowCompleted: { backgroundColor: '#0A1A0A', borderColor: '#22C55E30' },
  setNum: { flex: 1, fontSize: 14, fontWeight: '600', color: '#FFFFFF' },
  setReps: { flex: 1, fontSize: 14, color: '#A1A1AA' },
  setWeight: { flex: 1, fontSize: 14, color: '#A1A1AA' },
  setTextCompleted: { color: '#22C55E' },
  timerOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.9)', zIndex: 100, justifyContent: 'center', alignItems: 'center' },
  timerCard: { backgroundColor: '#0A0A0A', borderRadius: 24, padding: 40, alignItems: 'center', borderWidth: 1, borderColor: '#27272A', width: '80%' },
  timerLabel: { fontSize: 12, color: '#71717A', letterSpacing: 2, marginBottom: 12 },
  timerValue: { fontSize: 48, fontWeight: '900', color: '#FFFFFF', marginBottom: 20 },
  timerBarBg: { width: '100%', height: 6, backgroundColor: '#27272A', borderRadius: 3, overflow: 'hidden', marginBottom: 20 },
  timerBarFill: { height: 6, backgroundColor: '#FFFFFF', borderRadius: 3 },
  skipBtn: { paddingHorizontal: 24, paddingVertical: 10, borderRadius: 20, borderWidth: 1, borderColor: '#27272A' },
  skipBtnText: { fontSize: 14, color: '#A1A1AA', fontWeight: '600' },
});
