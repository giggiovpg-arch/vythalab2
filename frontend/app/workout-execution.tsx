import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert, Vibration, Modal } from 'react-native';
import SafeScreen from '../components/SafeScreen';
import RPESelector from '../components/RPESelector';
import ProgressionSuggestion from '../components/ProgressionSuggestion';
import PRCelebrationModal from '../components/PRCelebrationModal';
import { haptic } from '../lib/haptic';
import { useToast } from '../components/Toast';
import { useState, useEffect, useRef } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { isTimerBasedExercise, formatDuration, estimateCardioCalories } from '../lib/cardio';
import { audioCoach } from '../lib/audioCoach';


const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface SetData {
  set_number: number;
  reps: number;          // duração em segundos quando exercício é cardio
  weight: number;        // distância em km quando exercício é cardio
  completed: boolean;
  previous_reps?: number;
  previous_weight?: number;
  rpe?: number;
  // Cardio-only runtime fields (não persistidos):
  cardioRunning?: boolean;
  cardioStartedAt?: number;  // timestamp ms quando o start foi apertado
}

interface ExerciseData {
  exercise_name: string;
  sets: SetData[];
  rest_seconds: number;
  timerActive: boolean;
  timerSeconds: number;
  // Cardio fields:
  isCardio?: boolean;
  targetMinutes?: number;   // duração planejada
  targetKm?: number;        // distância planejada
}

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
      timerRefs.current.forEach(t => clearTimeout(t));
    };
  }, []);

  // Timer tick effect (rest timer countdown + cardio count-up)
  useEffect(() => {
    const interval = setInterval(() => {
      setExercises(prev => {
        let changed = false;
        const updated = prev.map((ex, idx) => {
          let newEx = ex;
          if (ex.timerActive && ex.timerSeconds > 0) {
            changed = true;
            newEx = { ...newEx, timerSeconds: newEx.timerSeconds - 1 };
          } else if (ex.timerActive && ex.timerSeconds <= 0) {
            changed = true;
            Vibration.vibrate([0, 400, 200, 400]);
            audioCoach.restDone();
            newEx = { ...newEx, timerActive: false, timerSeconds: 0 };
          }
          // Audio coach: warn at 10s and 3s of rest timer
          if (newEx.timerActive && newEx.timerSeconds === 10) {
            audioCoach.rest10();
          }
          if (newEx.timerActive && newEx.timerSeconds === 3) {
            audioCoach.rest3();
          }
          // Cardio count-up: increment seconds in set.reps for any running block
          if (newEx.isCardio) {
            const runningIdx = newEx.sets.findIndex((s) => s.cardioRunning);
            if (runningIdx >= 0) {
              changed = true;
              const newSets = newEx.sets.map((s, i) =>
                i === runningIdx ? { ...s, reps: s.reps + 1 } : s,
              );
              newEx = { ...newEx, sets: newSets };
            }
          }
          return newEx;
        });
        return changed ? updated : prev;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, []);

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
        const res = await fetch(`${BACKEND_URL}/api/workout-sessions/previous/${workoutData.workout_id}`, {
          headers: { 'Authorization': `Bearer ${token}` },
        });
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
          targetMinutes: cardio ? (ex.reps || 20) : undefined,
          targetKm: cardio ? (ex.weight || 0) : undefined,
          sets: Array.from({ length: ex.sets }, (_, i) => ({
            set_number: i + 1,
            reps: cardio ? 0 : (prevSets[i]?.reps || ex.reps),
            weight: cardio ? 0 : (prevSets[i]?.weight || ex.weight),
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

  const updateSetValue = (exIdx: number, setIdx: number, field: 'reps' | 'weight', value: string) => {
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
    const targetIdx = sets.findIndex(s => !s.completed);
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

  const totalVolume = exercises.reduce((sum, ex) =>
    sum + ex.sets.filter(s => s.completed).reduce((ss, s) => ss + s.weight * s.reps, 0), 0);
  const completedSets = exercises.reduce((sum, ex) => sum + ex.sets.filter(s => s.completed).length, 0);
  const totalSetsCount = exercises.reduce((sum, ex) => sum + ex.sets.length, 0);

  const finishWorkout = async () => {
    const durationMinutes = Math.round((Date.now() - startTime) / 60000);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/workout-sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          workout_id: workoutId,
          workout_name: workoutName,
          exercises: exercises.map(ex => ({ exercise_name: ex.exercise_name, sets: ex.sets })),
          total_volume: totalVolume,
          duration_minutes: durationMinutes,
        }),
      });
      if (res.ok) {
        const saved = await res.json();
        setSummaryData({ sets: completedSets, volume: Math.round(totalVolume), duration: durationMinutes });
        if (saved && Array.isArray(saved.prs_hit) && saved.prs_hit.length > 0) {
          setPrsHit(saved.prs_hit);
        }
        setShowSummary(true);
      } else {
        Alert.alert('Erro', 'Falha ao salvar treino');
      }
    } catch (e) { Alert.alert('Erro', 'Falha ao salvar'); }
  };

  const formatTimer = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;

  return (
    <SafeScreen includeBottom>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity testID="back-btn" onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={24} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{workoutName}</Text>
        <TouchableOpacity testID="finish-workout-btn" onPress={finishWorkout}>
          <Text style={styles.finishText}>Salvar</Text>
        </TouchableOpacity>
      </View>

      {/* Stats */}
      <View style={styles.statsBar}>
        <View style={styles.statItem}><Text style={styles.statVal}>{Math.round(totalVolume)}kg</Text><Text style={styles.statLbl}>Volume</Text></View>
        <View style={styles.statItem}><Text style={styles.statVal}>{completedSets}/{totalSetsCount}</Text><Text style={styles.statLbl}>Séries</Text></View>
        <View style={styles.statItem}><Text style={styles.statVal}>{Math.round((Date.now() - startTime) / 60000)}m</Text><Text style={styles.statLbl}>Tempo</Text></View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {exercises.map((ex, exIdx) => (
          <View key={exIdx} style={styles.exerciseCard}>
            <TouchableOpacity onPress={() => router.push({ pathname: '/exercise-history', params: { name: ex.exercise_name } })}>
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
              <>
                {/* CARDIO BLOCK UI */}
                {(ex.targetMinutes || ex.targetKm) && (
                  <View style={styles.cardioTargetRow}>
                    <Ionicons name="flag-outline" size={14} color="#A1A1AA" />
                    <Text style={styles.cardioTargetText}>
                      Meta: {ex.targetMinutes ? `${ex.targetMinutes} min` : ''}
                      {ex.targetMinutes && ex.targetKm ? '  ·  ' : ''}
                      {ex.targetKm ? `${ex.targetKm} km` : ''}
                    </Text>
                  </View>
                )}
                {ex.sets.map((set, setIdx) => {
                  const elapsed = set.reps; // seconds
                  const targetSec = (ex.targetMinutes || 0) * 60;
                  const pct = targetSec > 0 ? Math.min(100, (elapsed / targetSec) * 100) : 0;
                  const kcal = estimateCardioCalories(ex.exercise_name, elapsed);
                  return (
                    <View
                      key={setIdx}
                      style={[
                        styles.cardioBlock,
                        set.completed && styles.cardioBlockDone,
                        set.cardioRunning && styles.cardioBlockRunning,
                      ]}
                    >
                      <View style={styles.cardioBlockHeader}>
                        <Text style={styles.cardioBlockNum}>Bloco {set.set_number}</Text>
                        {set.cardioRunning && (
                          <View style={styles.cardioLiveDot}>
                            <View style={styles.cardioLiveDotInner} />
                            <Text style={styles.cardioLiveText}>EM ANDAMENTO</Text>
                          </View>
                        )}
                        {set.completed && !set.cardioRunning && (
                          <View style={styles.cardioDoneBadge}>
                            <Ionicons name="checkmark-circle" size={14} color="#22C55E" />
                            <Text style={styles.cardioDoneText}>Concluído</Text>
                          </View>
                        )}
                      </View>

                      <Text style={[styles.cardioBigTimer, set.cardioRunning && { color: '#22C55E' }]}>
                        {formatDuration(elapsed)}
                      </Text>

                      {targetSec > 0 && (
                        <View style={styles.cardioProgBg}>
                          <View
                            style={[
                              styles.cardioProgFill,
                              { width: `${pct}%`, backgroundColor: pct >= 100 ? '#22C55E' : '#3B82F6' },
                            ]}
                          />
                        </View>
                      )}

                      <View style={styles.cardioStatsRow}>
                        <View style={styles.cardioStatCol}>
                          <Text style={styles.cardioStatLbl}>Distância (km)</Text>
                          <TextInput
                            style={styles.cardioDistanceInput}
                            value={String(set.weight || '')}
                            onChangeText={(v) => updateCardioDistance(exIdx, setIdx, v)}
                            keyboardType="numeric"
                            placeholder="0"
                            placeholderTextColor="#52525B"
                            testID={`cardio-km-${exIdx}-${setIdx}`}
                          />
                        </View>
                        <View style={styles.cardioStatCol}>
                          <Text style={styles.cardioStatLbl}>Kcal estimadas</Text>
                          <Text style={styles.cardioStatVal}>{kcal}</Text>
                        </View>
                      </View>

                      <View style={styles.cardioActionsRow}>
                        {!set.cardioRunning ? (
                          <TouchableOpacity
                            style={styles.cardioStartBtn}
                            onPress={() => startCardioBlock(exIdx, setIdx)}
                            testID={`cardio-start-${exIdx}-${setIdx}`}
                            activeOpacity={0.85}
                          >
                            <Ionicons name="play" size={20} color="#000" />
                            <Text style={styles.cardioStartText}>
                              {elapsed > 0 ? 'Continuar' : 'Iniciar'}
                            </Text>
                          </TouchableOpacity>
                        ) : (
                          <TouchableOpacity
                            style={styles.cardioStopBtn}
                            onPress={() => stopCardioBlock(exIdx, setIdx, false)}
                            testID={`cardio-stop-${exIdx}-${setIdx}`}
                            activeOpacity={0.85}
                          >
                            <Ionicons name="pause" size={20} color="#000" />
                            <Text style={styles.cardioStopText}>Pausar</Text>
                          </TouchableOpacity>
                        )}

                        {elapsed > 0 && !set.completed && (
                          <TouchableOpacity
                            style={styles.cardioCompleteBtn}
                            onPress={() => stopCardioBlock(exIdx, setIdx, true)}
                            testID={`cardio-complete-${exIdx}-${setIdx}`}
                            activeOpacity={0.85}
                          >
                            <Ionicons name="checkmark" size={20} color="#FFF" />
                          </TouchableOpacity>
                        )}

                        <TouchableOpacity
                          style={styles.cardioResetBtn}
                          onPress={() => resetCardioBlock(exIdx, setIdx)}
                          testID={`cardio-reset-${exIdx}-${setIdx}`}
                          activeOpacity={0.85}
                        >
                          <Ionicons name="refresh" size={18} color="#A1A1AA" />
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </>
            ) : (
              <>
                {/* Column Headers */}
                <View style={styles.colHeaders}>
                  <Text style={[styles.colH, { width: 32 }]}>Série</Text>
                  <Text style={[styles.colH, { flex: 1 }]}>Anterior</Text>
                  <Text style={[styles.colH, { width: 56 }]}>Reps</Text>
                  <Text style={[styles.colH, { width: 64 }]}>Peso(kg)</Text>
                  <Text style={[styles.colH, { width: 32 }]}></Text>
                </View>

                {/* Sets */}
                {ex.sets.map((set, setIdx) => (
              <View key={setIdx}>
                <View style={[styles.setRow, set.completed && styles.setRowDone]}>
                  <Text style={[styles.setNum, set.completed && styles.doneText]}>{set.set_number}</Text>
                  <Text style={[styles.prevText, { flex: 1 }]}>
                    {set.previous_reps != null ? `${set.previous_reps}x${set.previous_weight}kg` : '—'}
                  </Text>
                  <TextInput
                    testID={`reps-${exIdx}-${setIdx}`}
                    style={[styles.setInput, set.completed && styles.doneInput]}
                    value={String(set.reps)}
                    onChangeText={(v) => updateSetValue(exIdx, setIdx, 'reps', v)}
                    keyboardType="numeric"
                    selectTextOnFocus
                  />
                  <TextInput
                    testID={`weight-${exIdx}-${setIdx}`}
                    style={[styles.setInput, styles.weightInput, set.completed && styles.doneInput]}
                    value={String(set.weight)}
                    onChangeText={(v) => updateSetValue(exIdx, setIdx, 'weight', v)}
                    keyboardType="numeric"
                    selectTextOnFocus
                  />
                  <TouchableOpacity
                    testID={`plate-${exIdx}-${setIdx}`}
                    onPress={() =>
                      router.push({
                        pathname: '/plate-calculator',
                        params: { weight: String(set.weight) },
                      })
                    }
                    hitSlop={10}
                    style={styles.plateBtn}
                  >
                    <Ionicons name="disc-outline" size={20} color="#A1A1AA" />
                  </TouchableOpacity>
                  <TouchableOpacity testID={`check-${exIdx}-${setIdx}`} onPress={() => completeSet(exIdx, setIdx)} style={styles.checkBtn}>
                    <Ionicons name={set.completed ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={set.completed ? '#22C55E' : '#71717A'} />
                  </TouchableOpacity>
                </View>
                {/* RPE badge below row when set is completed */}
                {set.completed && (
                  <TouchableOpacity
                    testID={`rpe-badge-${exIdx}-${setIdx}`}
                    onPress={() => setRpeTarget({ exIdx, setIdx })}
                    style={styles.rpeBadgeRow}
                    activeOpacity={0.7}
                  >
                    {set.rpe ? (
                      <View style={[styles.rpePill, { backgroundColor: rpeColor(set.rpe) + '25', borderColor: rpeColor(set.rpe) + '60' }]}>
                        <Text style={[styles.rpePillText, { color: rpeColor(set.rpe) }]}>RPE {set.rpe}</Text>
                      </View>
                    ) : (
                      <View style={styles.rpePillEmpty}>
                        <Ionicons name="add-circle-outline" size={11} color="#71717A" />
                        <Text style={styles.rpePillEmptyText}>Adicionar RPE</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                )}
              </View>
            ))}
              </>
            )}

            {/* Timer Row (inline below sets) - only for non-cardio */}
            {!ex.isCardio && ex.timerActive && (
              <View style={styles.timerRow}>
                <TouchableOpacity testID={`timer-minus-${exIdx}`} onPress={() => adjustTimer(exIdx, -10)} style={styles.timerBtn}>
                  <Text style={styles.timerBtnText}>-10s</Text>
                </TouchableOpacity>
                <View style={styles.timerCenter}>
                  <Ionicons name="timer-outline" size={16} color="#A1A1AA" />
                  <Text style={styles.timerValue}>{formatTimer(ex.timerSeconds)}</Text>
                </View>
                <TouchableOpacity testID={`timer-plus-${exIdx}`} onPress={() => adjustTimer(exIdx, 10)} style={styles.timerBtn}>
                  <Text style={styles.timerBtnText}>+10s</Text>
                </TouchableOpacity>
                <TouchableOpacity testID={`timer-skip-${exIdx}`} onPress={() => skipTimer(exIdx)} style={styles.timerSkipBtn}>
                  <Ionicons name="play-skip-forward" size={14} color="#FFF" />
                </TouchableOpacity>
              </View>
            )}

            {/* Add/Remove Set buttons */}
            <View style={styles.setActions}>
              <TouchableOpacity testID={`remove-set-${exIdx}`} onPress={() => removeSet(exIdx)} style={styles.setActionBtn}>
                <Ionicons name="remove" size={16} color="#71717A" />
                <Text style={styles.setActionText}>Série</Text>
              </TouchableOpacity>
              <TouchableOpacity testID={`add-set-${exIdx}`} onPress={() => addSet(exIdx)} style={styles.setActionBtn}>
                <Ionicons name="add" size={16} color="#FFF" />
                <Text style={styles.setActionTextW}>Série</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </ScrollView>

      {/* Summary Modal */}
      <Modal visible={showSummary} animationType="fade" transparent>
        <View style={styles.summaryOverlay}>
          <View style={styles.summaryCard}>
            <Ionicons name="checkmark-circle" size={48} color="#22C55E" />
            <Text style={styles.summaryTitle}>Treino Concluído! 💪</Text>
            <Text style={styles.summaryWorkoutName}>{workoutName}</Text>

            <View style={styles.summaryStats}>
              <View style={styles.summaryStatItem}>
                <Text style={styles.summaryStatValue}>{summaryData.sets}</Text>
                <Text style={styles.summaryStatLabel}>Séries</Text>
              </View>
              <View style={styles.summaryStatItem}>
                <Text style={styles.summaryStatValue}>{summaryData.volume}kg</Text>
                <Text style={styles.summaryStatLabel}>Volume Total</Text>
              </View>
              <View style={styles.summaryStatItem}>
                <Text style={styles.summaryStatValue}>{summaryData.duration}min</Text>
                <Text style={styles.summaryStatLabel}>Duração</Text>
              </View>
            </View>

            <TouchableOpacity testID="close-summary-btn" style={styles.summaryBtn} onPress={() => { setShowSummary(false); router.replace('/(tabs)'); }}>
              <Text style={styles.summaryBtnText}>Voltar ao Dashboard</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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

// Color mapping for RPE pill
const rpeColor = (rpe: number): string => {
  if (rpe <= 7) return '#22C55E';
  if (rpe <= 8) return '#FACC15';
  if (rpe <= 9) return '#F97316';
  return '#EF4444';
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#27272A' },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#FFF', flex: 1, textAlign: 'center', marginHorizontal: 8 },
  finishText: { fontSize: 14, fontWeight: '700', color: '#22C55E' },
  statsBar: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#27272A' },
  statItem: { flex: 1, alignItems: 'center' },
  statVal: { fontSize: 16, fontWeight: '800', color: '#FFF' },
  statLbl: { fontSize: 9, color: '#71717A', textTransform: 'uppercase', marginTop: 2 },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 100 },
  exerciseCard: { marginBottom: 20, backgroundColor: '#0A0A0A', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#27272A' },
  exerciseName: { fontSize: 15, fontWeight: '700', color: '#FFF' },
  exerciseNameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  colHeaders: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, marginBottom: 4 },
  colH: { fontSize: 9, color: '#71717A', textTransform: 'uppercase', fontWeight: '600', textAlign: 'center' },
  setRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 4, borderRadius: 8, marginBottom: 2 },
  setRowDone: { backgroundColor: '#0A1A0A' },
  setNum: { width: 32, fontSize: 13, fontWeight: '600', color: '#A1A1AA', textAlign: 'center' },
  prevText: { fontSize: 11, color: '#71717A', textAlign: 'center' },
  setInput: { width: 56, height: 34, backgroundColor: '#121212', borderRadius: 8, color: '#FFF', fontSize: 14, fontWeight: '600', textAlign: 'center', borderWidth: 1, borderColor: '#27272A' },
  weightInput: { width: 64, marginLeft: 6 },
  plateBtn: { width: 28, height: 34, justifyContent: 'center', alignItems: 'center', marginLeft: 2 },
  doneInput: { backgroundColor: '#0A1A0A', borderColor: '#22C55E30' },
  doneText: { color: '#22C55E' },
  checkBtn: { width: 32, alignItems: 'center' },
  timerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#121212', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, marginTop: 8, gap: 8 },
  timerBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: '#27272A' },
  timerBtnText: { fontSize: 11, color: '#A1A1AA', fontWeight: '600' },
  timerCenter: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1, justifyContent: 'center' },
  timerValue: { fontSize: 18, fontWeight: '800', color: '#FFF', fontVariant: ['tabular-nums'] },
  timerSkipBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: '#EF4444' },
  setActions: { flexDirection: 'row', justifyContent: 'center', gap: 12, marginTop: 8 },
  setActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#27272A' },
  setActionText: { fontSize: 11, color: '#71717A', fontWeight: '600' },
  setActionTextW: { fontSize: 11, color: '#FFF', fontWeight: '600' },
  summaryOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  summaryCard: { backgroundColor: '#0A0A0A', borderRadius: 20, padding: 32, width: '100%', alignItems: 'center', borderWidth: 1, borderColor: '#27272A' },
  summaryTitle: { fontSize: 22, fontWeight: '900', color: '#FFF', marginTop: 16 },
  summaryWorkoutName: { fontSize: 14, color: '#71717A', marginTop: 4 },
  summaryStats: { flexDirection: 'row', gap: 16, marginVertical: 24, width: '100%' },
  summaryStatItem: { flex: 1, alignItems: 'center', backgroundColor: '#121212', borderRadius: 12, paddingVertical: 16, borderWidth: 1, borderColor: '#27272A' },
  summaryStatValue: { fontSize: 20, fontWeight: '800', color: '#FFF' },
  summaryStatLabel: { fontSize: 10, color: '#71717A', marginTop: 4, textTransform: 'uppercase' },
  summaryBtn: { backgroundColor: '#FFF', borderRadius: 50, paddingVertical: 14, paddingHorizontal: 32, width: '100%', alignItems: 'center' },
  summaryBtnText: { fontSize: 15, fontWeight: '700', color: '#000' },
  // RPE badge below set rows
  rpeBadgeRow: { paddingHorizontal: 4, marginBottom: 4 },
  rpePill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, marginLeft: 32 },
  rpePillText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  rpePillEmpty: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: '#27272A', borderStyle: 'dashed', marginLeft: 32 },
  rpePillEmptyText: { fontSize: 10, color: '#71717A', fontWeight: '700' },
});

// ─── Cardio block styles ───────────────────────────
const cardioStyles = StyleSheet.create({
  /* placeholder to satisfy unused */
});

// Append cardio styles into the main `styles` object via Object.assign
Object.assign(styles, {
  cardioTargetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
    paddingTop: 4,
    paddingBottom: 8,
  },
  cardioTargetText: { color: '#A1A1AA', fontSize: 12, fontWeight: '600' },

  cardioBlock: {
    backgroundColor: '#0A0A0A',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#1F1F22',
    padding: 14,
    marginBottom: 10,
    gap: 10,
  },
  cardioBlockRunning: { borderColor: '#22C55E60', backgroundColor: '#062416' },
  cardioBlockDone: { borderColor: '#22C55E40', opacity: 0.85 },

  cardioBlockHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardioBlockNum: { color: '#FFF', fontSize: 13, fontWeight: '900', letterSpacing: 0.3 },
  cardioLiveDot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(34,197,94,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(34,197,94,0.4)',
  },
  cardioLiveDotInner: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#22C55E',
  },
  cardioLiveText: { color: '#22C55E', fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  cardioDoneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(34,197,94,0.10)',
  },
  cardioDoneText: { color: '#22C55E', fontSize: 11, fontWeight: '800' },

  cardioBigTimer: {
    color: '#FFF',
    fontSize: 56,
    fontWeight: '900',
    letterSpacing: -2,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },

  cardioProgBg: {
    height: 6,
    backgroundColor: '#1F1F22',
    borderRadius: 3,
    overflow: 'hidden',
  },
  cardioProgFill: { height: 6, borderRadius: 3 },

  cardioStatsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  cardioStatCol: {
    flex: 1,
    backgroundColor: '#121214',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#1F1F22',
  },
  cardioStatLbl: { color: '#71717A', fontSize: 10, fontWeight: '800', letterSpacing: 0.5, marginBottom: 4 },
  cardioStatVal: { color: '#FFF', fontSize: 18, fontWeight: '900' },
  cardioDistanceInput: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: '900',
    padding: 0,
    margin: 0,
  },

  cardioActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  cardioStartBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#22C55E',
    borderRadius: 14,
    paddingVertical: 14,
  },
  cardioStartText: { color: '#000', fontSize: 15, fontWeight: '900' },
  cardioStopBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FACC15',
    borderRadius: 14,
    paddingVertical: 14,
  },
  cardioStopText: { color: '#000', fontSize: 15, fontWeight: '900' },
  cardioCompleteBtn: {
    width: 50,
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#3B82F6',
  },
  cardioResetBtn: {
    width: 50,
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1F1F22',
    borderWidth: 1,
    borderColor: '#27272A',
  },
});
