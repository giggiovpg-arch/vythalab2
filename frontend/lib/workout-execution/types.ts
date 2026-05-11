/**
 * Type definitions shared across the workout-execution screen and its
 * sub-components. Keeping these in a dedicated module lets us split the
 * 800+ line workout-execution.tsx into focused presentational pieces
 * without circular imports.
 */

export interface SetData {
  set_number: number;
  reps: number; // duração em segundos quando exercício é cardio
  weight: number; // distância em km quando exercício é cardio
  completed: boolean;
  previous_reps?: number;
  previous_weight?: number;
  rpe?: number;
  // Cardio-only runtime fields (não persistidos):
  cardioRunning?: boolean;
  cardioStartedAt?: number; // timestamp ms quando o start foi apertado
}

export interface ExerciseData {
  exercise_name: string;
  sets: SetData[];
  rest_seconds: number;
  timerActive: boolean;
  timerSeconds: number;
  // Cardio fields:
  isCardio?: boolean;
  targetMinutes?: number; // duração planejada
  targetKm?: number; // distância planejada
}

/** Color mapping for the RPE badge (1-10 scale). */
export const rpeColor = (rpe: number): string => {
  if (rpe <= 7) return '#22C55E';
  if (rpe <= 8) return '#FACC15';
  if (rpe <= 9) return '#F97316';
  return '#EF4444';
};

export const formatTimer = (s: number): string =>
  `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;
