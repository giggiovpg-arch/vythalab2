import { View, Text, ScrollView, TouchableOpacity, Alert } from 'react-native';
import SafeScreen from '../components/SafeScreen';
import RPESelector from '../components/RPESelector';
import ProgressionSuggestion from '../components/ProgressionSuggestion';
import PRCelebrationModal from '../components/PRCelebrationModal';
import CardioBlocks from '../components/workout-execution/CardioBlocks';
import StrengthSets from '../components/workout-execution/StrengthSets';
import WorkoutSummaryModal from '../components/workout-execution/WorkoutSummaryModal';
import { haptic } from '../lib/haptic';
import { useState, useEffect, useRef } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { isTimerBasedExercise } from '../lib/cardio';
import { audioCoach } from '../lib/audioCoach';
import { styles } from '../lib/workout-execution/styles';
import { formatTimer } from '../lib/workout-execution/types';
import type { ExerciseData } from '../lib/workout-execution/types';
import { useWorkoutTimer } from '../lib/workout-execution/useWorkoutTimer';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

/**
 * Workout-execution screen. Composes presentational pieces (CardioBlocks,
 * StrengthSets, WorkoutSummaryModal) and owns the mutating state for the
 * active session. The rest-/cardio-timer tick lives in useWorkoutTimer.
 */
export default function WorkoutExecutionScreen() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const [exercises, setExercises] = useState<ExerciseData[]>([]);
  const [workoutName, setWorkoutName] = useState('');
  const [workoutId, setWorkoutId] = useState('');
  const [startTime] = useState<number>(Date.now());
  const [showSummary, setShowSummary] = useState(false);
  const [summaryData, setSummaryData] = useState({ sets: 0, volume: 0, duration: 0 });
  const [rpeTarget, setRpeTarget] = useState<{ exIdx: number; setIdx: number } | null>(null);
  const [prsHit, setPrsHit] = useState<any[]>([]);
  const timerRefs = useRef<Map<number, NodeJS.Timeout>>(new Map());

  useEffect(() => {
    loadWorkout();
    return () => {
      timerRefs.current.forEach((t) => clearTimeout(t));
    };
  }, []);

  // 1Hz rest-timer + cardio count-up tick.
  useWorkoutTimer(setExercises);

  // ─── Cardio block controls ───────────────────────────
  const startCardioBlock = (exIdx: number, setIdx: number) => {
    haptic.medium();
    const updated = exercises.map((ex, ei) => ({
      ...ex,
      sets: ex.sets.map((s, si) => {
        if (ei === exIdx && si === setIdx) {
          return { ...s, cardioRunning: true, cardioStartedAt: Date.now() };
        }
        // Pause other running cardio blocks (only one at a time)
        if (s.cardioRunning) return { ...s, cardioRunning: false };
        return s;
      }),
    }));
    setExercises(updated);
  };

  const stopCardioBlock = (exIdx: number, setIdx: number, complete: boolean) => {
    haptic.light();
    const updated = [...exercises];
    updated[exIdx].sets[setIdx] = {
      ...updated[exIdx].sets[setIdx],
      cardioRunning: false,
      completed: complete ? true : updated[exIdx].sets[setIdx].completed,
    };
    setExercises(updated);
  };

  const resetCardioBlock = (exIdx: number, setIdx: number) => {
    haptic.light();
    const updated = [...exercises];
    updated[exIdx].sets[setIdx] = {
      ...updated[exIdx].sets[setIdx],
      reps: 0,
      cardioRunning: false,
      completed: false,
      cardioStartedAt: undefined,
    };
    setExercises(updated);
  };

  const updateCardioDistance = (exIdx: number, setIdx: number, kmStr: string) => {
    const updated = [...exercises];
    updated[exIdx].sets[setIdx] = {
      ...updated[exIdx].sets[setIdx],
      weight: parseFloat(kmStr) || 0,
    };
    setExercises(updated);
  };

  const loadWorkout = async () => {
    try {
      const workoutData = params.workout ? JSON.parse(params.workout as string) : null;
      if (!workoutData) return;
      setWorkoutName(workoutData.name);
      setWorkoutId(workoutData.workout_id);

      // Fetch previous session data
      let previousData: any = {};
      try {
        const token = await AsyncStorage.getItem('session_token');
        const res = await fetch(
          `${BACKEND_URL}/api/workout-sessions/previous/${workoutData.workout_id}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (res.ok) previousData = await res.json();
      } catch (e) {}

      const prevExercises = previousData?.exercises || [];

      const exs: ExerciseData[] = workoutData.exercises.map((ex: any) => {
        const cardio = isTimerBasedExercise(ex.name);
        const prevEx = prevExercises.find((pe: any) => pe.exercise_name === ex.name);
        const prevSets = prevEx?.sets || [];
        return {
          exercise_name: ex.name,
          rest_seconds: ex.rest_seconds || 60,
          timerActive: false,
          timerSeconds: 0,
          isCardio: cardio,
          targetMinutes: cardio ? ex.reps || 20 : undefined,
          targetKm: cardio ? ex.weight || 0 : undefined,
          sets: Array.from({ length: ex.sets }, (_, i) => ({
            set_number: i + 1,
            reps: cardio ? 0 : prevSets[i]?.reps || ex.reps,
            weight: cardio ? 0 : prevSets[i]?.weight || ex.weight,
            completed: false,
            previous_reps: prevSets[i]?.reps,
            previous_weight: prevSets[i]?.weight,
          })),
        };
      });
      setExercises(exs);
    } catch (e) {
      console.log('Error loading workout:', e);
    }
  };

  const updateSetValue = (
    exIdx: number,
    setIdx: number,
    field: 'reps' | 'weight',
    value: string,
  ) => {
    const updated = [...exercises];
    const num = parseFloat(value) || 0;
    updated[exIdx].sets[setIdx][field] = num;
    setExercises(updated);
  };

  const completeSet = (exIdx: number, setIdx: number) => {
    const updated = [...exercises];
    const wasCompleted = updated[exIdx].sets[setIdx].completed;
    updated[exIdx].sets[setIdx].completed = !wasCompleted;
    if (!wasCompleted) {
      haptic.medium();
      audioCoach.setComplete();
      // Start timer for this exercise
      updated[exIdx].timerActive = true;
      updated[exIdx].timerSeconds = updated[exIdx].rest_seconds;
      // Voice announce rest start (only if rest > 15s, avoid spam)
      if (updated[exIdx].rest_seconds >= 15) {
        audioCoach.restStart(updated[exIdx].rest_seconds);
      }
    } else {
      haptic.light();
      // Clear RPE if uncompleted
      updated[exIdx].sets[setIdx].rpe = undefined;
    }
    setExercises(updated);
    // Open RPE selector after completing (not on un-complete)
    if (!wasCompleted) {
      setRpeTarget({ exIdx, setIdx });
    }
  };

  const setRpeForTarget = (rpe: number) => {
    if (!rpeTarget) return;
    const updated = [...exercises];
    updated[rpeTarget.exIdx].sets[rpeTarget.setIdx].rpe = rpe;
    setExercises(updated);
  };

  const applySuggestion = (exIdx: number, weight: number, reps: number) => {
    const updated = [...exercises];
    // Apply to first incomplete set, otherwise to first set
    const sets = updated[exIdx].sets;
    const targetIdx = sets.findIndex((s) => !s.completed);
    const idx = targetIdx >= 0 ? targetIdx : 0;
    sets[idx] = { ...sets[idx], weight, reps };
    setExercises(updated);
  };

  const addSet = (exIdx: number) => {
    const updated = [...exercises];
    const lastSet = updated[exIdx].sets[updated[exIdx].sets.length - 1];
    updated[exIdx].sets.push({
      set_number: updated[exIdx].sets.length + 1,
      reps: lastSet?.reps || 12,
      weight: lastSet?.weight || 0,
      completed: false,
    });
    setExercises(updated);
  };

  const removeSet = (exIdx: number) => {
    const updated = [...exercises];
    if (updated[exIdx].sets.length > 1) {
      updated[exIdx].sets.pop();
      setExercises(updated);
    }
  };

  const adjustTimer = (exIdx: number, delta: number) => {
    const updated = [...exercises];
    updated[exIdx].timerSeconds = Math.max(0, updated[exIdx].timerSeconds + delta);
    setExercises(updated);
  };

  const skipTimer = (exIdx: number) => {
    const updated = [...exercises];
    updated[exIdx].timerActive = false;
    updated[exIdx].timerSeconds = 0;
    setExercises(updated);
  };

  // ─── Derived stats ───────────────────────────────────
  const totalVolume = exercises.reduce(
    (sum, ex) =>
      sum + ex.sets.filter((s) => s.completed).reduce((ss, s) => ss + s.weight * s.reps, 0),
    0,
  );
  const completedSets = exercises.reduce(
    (sum, ex) => sum + ex.sets.filter((s) => s.completed).length,
    0,
  );
  const totalSetsCount = exercises.reduce((sum, ex) => sum + ex.sets.length, 0);

  const finishWorkout = async () => {
    const durationMinutes = Math.round((Date.now() - startTime) / 60000);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/workout-sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          workout_id: workoutId,
          workout_name: workoutName,
          exercises: exercises.map((ex) => ({ exercise_name: ex.exercise_name, sets: ex.sets })),
          total_volume: totalVolume,
          duration_minutes: durationMinutes,
        }),
      });
      if (res.ok) {
        const saved = await res.json();
        setSummaryData({
          sets: completedSets,
          volume: Math.round(totalVolume),
          duration: durationMinutes,
        });
        if (saved && Array.isArray(saved.prs_hit) && saved.prs_hit.length > 0) {
          setPrsHit(saved.prs_hit);
        }
        setShowSummary(true);
      } else {
        Alert.alert('Erro', 'Falha ao salvar treino');
      }
    } catch (e) {
      Alert.alert('Erro', 'Falha ao salvar');
    }
  };

  return (
    <SafeScreen includeBottom>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity testID="back-btn" onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={24} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {workoutName}
        </Text>
        <TouchableOpacity testID="finish-workout-btn" onPress={finishWorkout}>
          <Text style={styles.finishText}>Salvar</Text>
        </TouchableOpacity>
      </View>

      {/* Stats */}
      <View style={styles.statsBar}>
        <View style={styles.statItem}>
          <Text style={styles.statVal}>{Math.round(totalVolume)}kg</Text>
          <Text style={styles.statLbl}>Volume</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statVal}>
            {completedSets}/{totalSetsCount}
          </Text>
          <Text style={styles.statLbl}>Séries</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statVal}>{Math.round((Date.now() - startTime) / 60000)}m</Text>
          <Text style={styles.statLbl}>Tempo</Text>
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {exercises.map((ex, exIdx) => (
          <View key={exIdx} style={styles.exerciseCard}>
            <TouchableOpacity
              onPress={() =>
                router.push({ pathname: '/exercise-history', params: { name: ex.exercise_name } })
              }
            >
              <View style={styles.exerciseNameRow}>
                <Text style={styles.exerciseName}>{ex.exercise_name}</Text>
                <Ionicons name="stats-chart-outline" size={14} color="#71717A" />
              </View>
            </TouchableOpacity>

            {/* AI Progression Suggestion (Pro feature, locked teaser for free) */}
            <ProgressionSuggestion
              exerciseName={ex.exercise_name}
              onApply={(w, r) => applySuggestion(exIdx, w, r)}
            />

            {ex.isCardio ? (
              <CardioBlocks
                exercise={ex}
                exIdx={exIdx}
                onStart={startCardioBlock}
                onStop={stopCardioBlock}
                onReset={resetCardioBlock}
                onDistanceChange={updateCardioDistance}
              />
            ) : (
              <StrengthSets
                exercise={ex}
                exIdx={exIdx}
                onUpdateSet={updateSetValue}
                onCompleteSet={completeSet}
                onOpenRpe={(eI, sI) => setRpeTarget({ exIdx: eI, setIdx: sI })}
              />
            )}

            {/* Timer Row (inline below sets) - only for non-cardio */}
            {!ex.isCardio && ex.timerActive && (
              <View style={styles.timerRow}>
                <TouchableOpacity
                  testID={`timer-minus-${exIdx}`}
                  onPress={() => adjustTimer(exIdx, -10)}
                  style={styles.timerBtn}
                >
                  <Text style={styles.timerBtnText}>-10s</Text>
                </TouchableOpacity>
                <View style={styles.timerCenter}>
                  <Ionicons name="timer-outline" size={16} color="#A1A1AA" />
                  <Text style={styles.timerValue}>{formatTimer(ex.timerSeconds)}</Text>
                </View>
                <TouchableOpacity
                  testID={`timer-plus-${exIdx}`}
                  onPress={() => adjustTimer(exIdx, 10)}
                  style={styles.timerBtn}
                >
                  <Text style={styles.timerBtnText}>+10s</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID={`timer-skip-${exIdx}`}
                  onPress={() => skipTimer(exIdx)}
                  style={styles.timerSkipBtn}
                >
                  <Ionicons name="play-skip-forward" size={14} color="#FFF" />
                </TouchableOpacity>
              </View>
            )}

            {/* Add/Remove Set buttons */}
            <View style={styles.setActions}>
              <TouchableOpacity
                testID={`remove-set-${exIdx}`}
                onPress={() => removeSet(exIdx)}
                style={styles.setActionBtn}
              >
                <Ionicons name="remove" size={16} color="#71717A" />
                <Text style={styles.setActionText}>Série</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID={`add-set-${exIdx}`}
                onPress={() => addSet(exIdx)}
                style={styles.setActionBtn}
              >
                <Ionicons name="add" size={16} color="#FFF" />
                <Text style={styles.setActionTextW}>Série</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </ScrollView>

      {/* Summary Modal */}
      <WorkoutSummaryModal
        visible={showSummary}
        workoutName={workoutName}
        sets={summaryData.sets}
        volume={summaryData.volume}
        duration={summaryData.duration}
        onClose={() => setShowSummary(false)}
      />

      {/* PR Celebration Modal (shown after save if any PRs hit) */}
      <PRCelebrationModal
        visible={prsHit.length > 0}
        prs={prsHit}
        onClose={() => setPrsHit([])}
      />

      {/* RPE Selector — with plateau awareness */}
      <RPESelector
        visible={!!rpeTarget}
        onClose={() => setRpeTarget(null)}
        onSelect={(rpe) => setRpeForTarget(rpe)}
        previousRpe={
          rpeTarget
            ? (() => {
                const ex = exercises[rpeTarget.exIdx];
                // Find the most recent RPE value before this set
                for (let i = rpeTarget.setIdx - 1; i >= 0; i--) {
                  if (ex.sets[i].rpe) return ex.sets[i].rpe;
                }
                return undefined;
              })()
            : undefined
        }
        recentHighRpeCount={
          rpeTarget
            ? exercises[rpeTarget.exIdx].sets
                .slice(0, rpeTarget.setIdx)
                .filter((s) => s.rpe && s.rpe >= 9).length
            : 0
        }
      />
    </SafeScreen>
  );
}
