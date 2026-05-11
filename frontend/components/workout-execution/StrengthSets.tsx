import React from 'react';
import { View, Text, TouchableOpacity, TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { styles } from '../../lib/workout-execution/styles';
import { rpeColor } from '../../lib/workout-execution/types';
import type { ExerciseData, SetData } from '../../lib/workout-execution/types';

interface Props {
  exercise: ExerciseData;
  exIdx: number;
  onUpdateSet: (exIdx: number, setIdx: number, field: 'reps' | 'weight', value: string) => void;
  onCompleteSet: (exIdx: number, setIdx: number) => void;
  onOpenRpe: (exIdx: number, setIdx: number) => void;
}

/**
 * Renders the column-based strength-set table for a single exercise.
 * Pure presentational — mutation callbacks belong to the parent screen.
 */
export default function StrengthSets({
  exercise: ex,
  exIdx,
  onUpdateSet,
  onCompleteSet,
  onOpenRpe,
}: Props) {
  const router = useRouter();
  return (
    <>
      <View style={styles.colHeaders}>
        <Text style={[styles.colH, { width: 32 }]}>Série</Text>
        <Text style={[styles.colH, { flex: 1 }]}>Anterior</Text>
        <Text style={[styles.colH, { width: 56 }]}>Reps</Text>
        <Text style={[styles.colH, { width: 64 }]}>Peso(kg)</Text>
        <Text style={[styles.colH, { width: 32 }]}></Text>
      </View>

      {ex.sets.map((set: SetData, setIdx: number) => (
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
              onChangeText={(v) => onUpdateSet(exIdx, setIdx, 'reps', v)}
              keyboardType="numeric"
              selectTextOnFocus
            />
            <TextInput
              testID={`weight-${exIdx}-${setIdx}`}
              style={[styles.setInput, styles.weightInput, set.completed && styles.doneInput]}
              value={String(set.weight)}
              onChangeText={(v) => onUpdateSet(exIdx, setIdx, 'weight', v)}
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
            <TouchableOpacity
              testID={`check-${exIdx}-${setIdx}`}
              onPress={() => onCompleteSet(exIdx, setIdx)}
              style={styles.checkBtn}
            >
              <Ionicons
                name={set.completed ? 'checkmark-circle' : 'ellipse-outline'}
                size={24}
                color={set.completed ? '#22C55E' : '#71717A'}
              />
            </TouchableOpacity>
          </View>
          {/* RPE badge below row when set is completed */}
          {set.completed && (
            <TouchableOpacity
              testID={`rpe-badge-${exIdx}-${setIdx}`}
              onPress={() => onOpenRpe(exIdx, setIdx)}
              style={styles.rpeBadgeRow}
              activeOpacity={0.7}
            >
              {set.rpe ? (
                <View
                  style={[
                    styles.rpePill,
                    {
                      backgroundColor: rpeColor(set.rpe) + '25',
                      borderColor: rpeColor(set.rpe) + '60',
                    },
                  ]}
                >
                  <Text style={[styles.rpePillText, { color: rpeColor(set.rpe) }]}>
                    RPE {set.rpe}
                  </Text>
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
  );
}
