import React from 'react';
import { View, Text, TouchableOpacity, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatDuration, estimateCardioCalories } from '../../lib/cardio';
import { styles } from '../../lib/workout-execution/styles';
import type { ExerciseData, SetData } from '../../lib/workout-execution/types';

interface Props {
  exercise: ExerciseData;
  exIdx: number;
  onStart: (exIdx: number, setIdx: number) => void;
  onStop: (exIdx: number, setIdx: number, complete: boolean) => void;
  onReset: (exIdx: number, setIdx: number) => void;
  onDistanceChange: (exIdx: number, setIdx: number, kmStr: string) => void;
}

/**
 * Renders the cardio variant of a workout exercise: a list of cardio "blocks"
 * with a big live-timer, distance input, kcal estimate, and start/stop/reset
 * controls. Pure presentational — callbacks are owned by the parent screen.
 */
export default function CardioBlocks({
  exercise: ex,
  exIdx,
  onStart,
  onStop,
  onReset,
  onDistanceChange,
}: Props) {
  return (
    <>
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
      {ex.sets.map((set: SetData, setIdx: number) => {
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
                  onChangeText={(v) => onDistanceChange(exIdx, setIdx, v)}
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
                  onPress={() => onStart(exIdx, setIdx)}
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
                  onPress={() => onStop(exIdx, setIdx, false)}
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
                  onPress={() => onStop(exIdx, setIdx, true)}
                  testID={`cardio-complete-${exIdx}-${setIdx}`}
                  activeOpacity={0.85}
                >
                  <Ionicons name="checkmark" size={20} color="#FFF" />
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.cardioResetBtn}
                onPress={() => onReset(exIdx, setIdx)}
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
  );
}
