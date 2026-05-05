// Maps Portuguese exercise names to muscle groups + intensity weights.
// Used both by frontend (for previews) and as reference for backend.
//
// Each exercise can target multiple muscles with different relative loads
// (e.g. supino reto: chest 1.0, triceps 0.5, shoulders_front 0.4).

export type MuscleGroup =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'abs'
  | 'obliques'
  | 'glutes'
  | 'quads'
  | 'hamstrings'
  | 'calves';

interface Match {
  // substring (lowercase) -> partial keyword to match
  keywords: string[];
  // muscles trained: { muscle: relativeIntensity (0..1) }
  muscles: Partial<Record<MuscleGroup, number>>;
}

// Order matters: more specific matches FIRST.
export const EXERCISE_MUSCLE_MAP: Match[] = [
  // ===== Chest =====
  { keywords: ['supino reto'], muscles: { chest: 1, triceps: 0.4, shoulders: 0.3 } },
  { keywords: ['supino inclinado'], muscles: { chest: 0.9, shoulders: 0.5, triceps: 0.4 } },
  { keywords: ['supino declinado'], muscles: { chest: 0.9, triceps: 0.4 } },
  { keywords: ['supino'], muscles: { chest: 1, triceps: 0.4, shoulders: 0.3 } },
  { keywords: ['crucifixo'], muscles: { chest: 1, shoulders: 0.2 } },
  { keywords: ['peck deck', 'voador'], muscles: { chest: 1 } },
  { keywords: ['flexao', 'flexão', 'push up'], muscles: { chest: 0.9, triceps: 0.6, shoulders: 0.4, abs: 0.3 } },

  // ===== Back =====
  { keywords: ['levantamento terra', 'deadlift'], muscles: { back: 0.9, glutes: 0.9, hamstrings: 0.8, quads: 0.4, forearms: 0.4 } },
  { keywords: ['puxada frontal', 'pulldown'], muscles: { back: 1, biceps: 0.5 } },
  { keywords: ['puxada'], muscles: { back: 1, biceps: 0.5 } },
  { keywords: ['remada'], muscles: { back: 1, biceps: 0.5, forearms: 0.3 } },
  { keywords: ['barra fixa', 'pull up'], muscles: { back: 1, biceps: 0.6 } },
  { keywords: ['pullover'], muscles: { back: 0.8, chest: 0.4 } },

  // ===== Shoulders =====
  { keywords: ['desenvolvimento', 'shoulder press', 'arnold press'], muscles: { shoulders: 1, triceps: 0.5 } },
  { keywords: ['eleva\u00e7\u00e3o lateral', 'elevacao lateral'], muscles: { shoulders: 1 } },
  { keywords: ['eleva\u00e7\u00e3o frontal', 'elevacao frontal'], muscles: { shoulders: 1 } },
  { keywords: ['eleva\u00e7\u00e3o posterior', 'elevacao posterior', 'pec deck reverso'], muscles: { shoulders: 1, back: 0.4 } },
  { keywords: ['encolhimento', 'shrug'], muscles: { shoulders: 0.4, back: 0.7 } },

  // ===== Biceps =====
  { keywords: ['rosca direta'], muscles: { biceps: 1, forearms: 0.4 } },
  { keywords: ['rosca alternada'], muscles: { biceps: 1, forearms: 0.4 } },
  { keywords: ['rosca martelo', 'hammer'], muscles: { biceps: 0.8, forearms: 0.7 } },
  { keywords: ['rosca scott'], muscles: { biceps: 1 } },
  { keywords: ['rosca'], muscles: { biceps: 1, forearms: 0.3 } },

  // ===== Triceps =====
  { keywords: ['triceps testa', 'tr\u00edceps testa'], muscles: { triceps: 1 } },
  { keywords: ['triceps pulley', 'tr\u00edceps pulley', 'pulley triceps'], muscles: { triceps: 1 } },
  { keywords: ['triceps franc\u00eas', 'triceps frances', 'tr\u00edceps franc\u00eas'], muscles: { triceps: 1 } },
  { keywords: ['mergulho', 'dip'], muscles: { triceps: 0.9, chest: 0.5, shoulders: 0.3 } },
  { keywords: ['triceps', 'tr\u00edceps'], muscles: { triceps: 1 } },

  // ===== Legs =====
  { keywords: ['agachamento'], muscles: { quads: 1, glutes: 0.7, hamstrings: 0.4, abs: 0.3 } },
  { keywords: ['leg press'], muscles: { quads: 1, glutes: 0.6, hamstrings: 0.3 } },
  { keywords: ['cadeira extensora', 'extensora'], muscles: { quads: 1 } },
  { keywords: ['cadeira flexora', 'mesa flexora', 'flexora'], muscles: { hamstrings: 1 } },
  { keywords: ['stiff'], muscles: { hamstrings: 1, glutes: 0.6, back: 0.4 } },
  { keywords: ['hip thrust'], muscles: { glutes: 1, hamstrings: 0.5 } },
  { keywords: ['avan\u00e7o', 'lunge', 'b\u00falgaro', 'bulgaro'], muscles: { quads: 0.9, glutes: 0.8, hamstrings: 0.5 } },
  { keywords: ['gl\u00fateo', 'gluteo', 'kickback'], muscles: { glutes: 1 } },
  { keywords: ['panturrilha', 'gemeo', 'g\u00eameo', 'calf'], muscles: { calves: 1 } },

  // ===== Abs =====
  { keywords: ['prancha', 'plank'], muscles: { abs: 1, obliques: 0.4 } },
  { keywords: ['abdominal', 'crunch', 'abs'], muscles: { abs: 1 } },
  { keywords: ['oblique', 'lateral'], muscles: { obliques: 1 } },

  // ===== Forearms =====
  { keywords: ['punho', 'antebra\u00e7o', 'antebraco'], muscles: { forearms: 1 } },
];

export function lookupMuscles(exerciseName: string): Partial<Record<MuscleGroup, number>> {
  const name = (exerciseName || '').toLowerCase();
  for (const m of EXERCISE_MUSCLE_MAP) {
    if (m.keywords.some((k) => name.includes(k))) {
      return m.muscles;
    }
  }
  return {};
}

export interface MuscleHeatmapPayload {
  days: number;
  start_date: string;
  end_date: string;
  intensity: Record<MuscleGroup, number>; // 0..1 normalized
  total_sets: Record<MuscleGroup, number>;
  total_volume_kg: Record<MuscleGroup, number>;
  most_trained?: MuscleGroup;
  least_trained?: MuscleGroup;
}
