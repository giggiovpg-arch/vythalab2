import React from 'react';
import { View, Text, TouchableOpacity, Modal } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { styles } from '../../lib/workout-execution/styles';

interface Props {
  visible: boolean;
  workoutName: string;
  sets: number;
  volume: number;
  duration: number;
  onClose: () => void;
}

/**
 * Post-workout celebration modal. Shows quick aggregate stats and routes
 * the user back to the dashboard on dismiss.
 */
export default function WorkoutSummaryModal({
  visible,
  workoutName,
  sets,
  volume,
  duration,
  onClose,
}: Props) {
  const router = useRouter();
  return (
    <Modal visible={visible} animationType="fade" transparent>
      <View style={styles.summaryOverlay}>
        <View style={styles.summaryCard}>
          <Ionicons name="checkmark-circle" size={48} color="#22C55E" />
          <Text style={styles.summaryTitle}>Treino Concluído! 💪</Text>
          <Text style={styles.summaryWorkoutName}>{workoutName}</Text>

          <View style={styles.summaryStats}>
            <View style={styles.summaryStatItem}>
              <Text style={styles.summaryStatValue}>{sets}</Text>
              <Text style={styles.summaryStatLabel}>Séries</Text>
            </View>
            <View style={styles.summaryStatItem}>
              <Text style={styles.summaryStatValue}>{volume}kg</Text>
              <Text style={styles.summaryStatLabel}>Volume Total</Text>
            </View>
            <View style={styles.summaryStatItem}>
              <Text style={styles.summaryStatValue}>{duration}min</Text>
              <Text style={styles.summaryStatLabel}>Duração</Text>
            </View>
          </View>

          <TouchableOpacity
            testID="close-summary-btn"
            style={styles.summaryBtn}
            onPress={() => {
              onClose();
              router.replace('/(tabs)');
            }}
          >
            <Text style={styles.summaryBtnText}>Voltar ao Dashboard</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
