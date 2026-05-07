/**
 * Pre-built workout templates library.
 * 5 free + 30 Pro templates covering all major splits.
 */
export interface TemplateExercise {
  name: string;
  sets: number;
  reps: number;
  weight: number;
  rest_seconds: number;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  category: 'full_body' | 'ppl' | 'upper_lower' | 'bro_split' | '5x5' | 'calisthenics' | 'cardio_hiit' | 'specialty';
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  goal: 'hypertrophy' | 'strength' | 'weight_loss' | 'endurance';
  duration_minutes: number;
  description: string;
  is_pro: boolean;
  exercises: TemplateExercise[];
}

export const WORKOUT_TEMPLATES: WorkoutTemplate[] = [
  // ============ FREE (5) ============
  {
    id: 't_free_fullbody_3x',
    name: 'Full Body 3x Iniciante',
    category: 'full_body',
    difficulty: 'beginner',
    goal: 'hypertrophy',
    duration_minutes: 50,
    description: 'Ideal para quem está começando. 3 dias por semana, todos os principais músculos.',
    is_pro: false,
    exercises: [
      { name: 'Agachamento Livre (Barra)', sets: 3, reps: 10, weight: 0, rest_seconds: 90 },
      { name: 'Supino Reto (Halter)', sets: 3, reps: 10, weight: 0, rest_seconds: 90 },
      { name: 'Remada Curvada (Barra)', sets: 3, reps: 10, weight: 0, rest_seconds: 90 },
      { name: 'Desenvolvimento (Halter)', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Rosca Direta (Barra)', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Abdominal Crunch', sets: 3, reps: 15, weight: 0, rest_seconds: 45 },
    ],
  },
  {
    id: 't_free_ppl_push',
    name: 'PPL — Push Day',
    category: 'ppl',
    difficulty: 'intermediate',
    goal: 'hypertrophy',
    duration_minutes: 60,
    description: 'Dia de empurrar (peito, ombros, tríceps).',
    is_pro: false,
    exercises: [
      { name: 'Supino Reto (Barra)', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Supino Inclinado (Halter)', sets: 3, reps: 10, weight: 0, rest_seconds: 75 },
      { name: 'Desenvolvimento Militar (Barra)', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Elevação Lateral (Halter)', sets: 3, reps: 12, weight: 0, rest_seconds: 45 },
      { name: 'Tríceps Pulley (Corda)', sets: 4, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Tríceps Testa (Barra)', sets: 3, reps: 10, weight: 0, rest_seconds: 60 },
    ],
  },
  {
    id: 't_free_ppl_pull',
    name: 'PPL — Pull Day',
    category: 'ppl',
    difficulty: 'intermediate',
    goal: 'hypertrophy',
    duration_minutes: 60,
    description: 'Dia de puxar (costas, bíceps).',
    is_pro: false,
    exercises: [
      { name: 'Levantamento Terra Convencional', sets: 4, reps: 6, weight: 0, rest_seconds: 120 },
      { name: 'Barra Fixa (Pronada)', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Remada Curvada (Barra)', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Puxada Frontal (Pegada Aberta)', sets: 3, reps: 10, weight: 0, rest_seconds: 75 },
      { name: 'Rosca Direta (Barra)', sets: 4, reps: 10, weight: 0, rest_seconds: 60 },
      { name: 'Rosca Martelo', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
    ],
  },
  {
    id: 't_free_ppl_legs',
    name: 'PPL — Leg Day',
    category: 'ppl',
    difficulty: 'intermediate',
    goal: 'hypertrophy',
    duration_minutes: 65,
    description: 'Dia de pernas completo (quadríceps, posterior, glúteo, panturrilha).',
    is_pro: false,
    exercises: [
      { name: 'Agachamento Livre (Barra)', sets: 4, reps: 8, weight: 0, rest_seconds: 120 },
      { name: 'Leg Press 45º', sets: 4, reps: 10, weight: 0, rest_seconds: 90 },
      { name: 'Stiff (Barra)', sets: 4, reps: 10, weight: 0, rest_seconds: 90 },
      { name: 'Cadeira Extensora', sets: 3, reps: 15, weight: 0, rest_seconds: 60 },
      { name: 'Mesa Flexora', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Panturrilha em Pé (Máquina)', sets: 4, reps: 15, weight: 0, rest_seconds: 45 },
    ],
  },
  {
    id: 't_free_5x5_a',
    name: 'StrongLifts 5x5 — Workout A',
    category: '5x5',
    difficulty: 'beginner',
    goal: 'strength',
    duration_minutes: 45,
    description: 'Clássico programa de força. Foco em compostos pesados.',
    is_pro: false,
    exercises: [
      { name: 'Agachamento Livre (Barra)', sets: 5, reps: 5, weight: 0, rest_seconds: 180 },
      { name: 'Supino Reto (Barra)', sets: 5, reps: 5, weight: 0, rest_seconds: 180 },
      { name: 'Remada Curvada (Barra)', sets: 5, reps: 5, weight: 0, rest_seconds: 180 },
    ],
  },

  // ============ PRO (30) ============
  // ----- PPL (3 templates) -----
  { id: 't_pro_ppl_push_v2', name: 'PPL Push (Volume Alto)', category: 'ppl', difficulty: 'advanced', goal: 'hypertrophy', duration_minutes: 75, description: 'Volume alto para hipertrofia avançada.', is_pro: true,
    exercises: [
      { name: 'Supino Reto (Barra)', sets: 5, reps: 6, weight: 0, rest_seconds: 120 },
      { name: 'Supino Inclinado (Halter)', sets: 4, reps: 10, weight: 0, rest_seconds: 90 },
      { name: 'Crucifixo Inclinado (Halter)', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Desenvolvimento (Halter)', sets: 4, reps: 10, weight: 0, rest_seconds: 90 },
      { name: 'Elevação Lateral (Halter)', sets: 4, reps: 15, weight: 0, rest_seconds: 45 },
      { name: 'Tríceps Pulley (Corda)', sets: 4, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Tríceps Francês (Halter)', sets: 3, reps: 10, weight: 0, rest_seconds: 60 },
    ]},
  { id: 't_pro_ppl_pull_v2', name: 'PPL Pull (Volume Alto)', category: 'ppl', difficulty: 'advanced', goal: 'hypertrophy', duration_minutes: 75, description: 'Costas + bíceps com volume alto.', is_pro: true,
    exercises: [
      { name: 'Barra Fixa (Pronada)', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Remada Curvada (Barra)', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Remada T-Bar', sets: 3, reps: 10, weight: 0, rest_seconds: 75 },
      { name: 'Puxada Frontal (Pegada Fechada)', sets: 3, reps: 10, weight: 0, rest_seconds: 75 },
      { name: 'Face Pull', sets: 3, reps: 15, weight: 0, rest_seconds: 45 },
      { name: 'Rosca Direta (Barra W)', sets: 4, reps: 10, weight: 0, rest_seconds: 60 },
      { name: 'Rosca Martelo na Corda', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
    ]},
  { id: 't_pro_ppl_legs_glute', name: 'PPL Legs (Foco Glúteo)', category: 'ppl', difficulty: 'intermediate', goal: 'hypertrophy', duration_minutes: 70, description: 'Pernas com ênfase em glúteos.', is_pro: true,
    exercises: [
      { name: 'Hip Thrust (Barra)', sets: 5, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Agachamento Sumô', sets: 4, reps: 10, weight: 0, rest_seconds: 90 },
      { name: 'Romeno Unilateral', sets: 3, reps: 10, weight: 0, rest_seconds: 75 },
      { name: 'Cadeira Abdutora', sets: 4, reps: 15, weight: 0, rest_seconds: 45 },
      { name: 'Coice na Polia', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Panturrilha Sentado', sets: 4, reps: 15, weight: 0, rest_seconds: 45 },
    ]},

  // ----- Upper/Lower (4 templates) -----
  { id: 't_pro_upper_a', name: 'Upper Body A (Hipertrofia)', category: 'upper_lower', difficulty: 'intermediate', goal: 'hypertrophy', duration_minutes: 65, description: 'Treino superior completo — dia A.', is_pro: true,
    exercises: [
      { name: 'Supino Reto (Barra)', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Remada Curvada (Halter)', sets: 4, reps: 10, weight: 0, rest_seconds: 90 },
      { name: 'Desenvolvimento (Halter)', sets: 3, reps: 10, weight: 0, rest_seconds: 75 },
      { name: 'Puxada Frontal (Pegada Aberta)', sets: 3, reps: 10, weight: 0, rest_seconds: 75 },
      { name: 'Rosca Direta (Halter)', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Tríceps Pulley (Barra)', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
    ]},
  { id: 't_pro_lower_a', name: 'Lower Body A (Força)', category: 'upper_lower', difficulty: 'intermediate', goal: 'strength', duration_minutes: 60, description: 'Inferior com foco em força.', is_pro: true,
    exercises: [
      { name: 'Agachamento Livre (Barra)', sets: 5, reps: 5, weight: 0, rest_seconds: 150 },
      { name: 'Stiff (Barra)', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Avanço (Halter)', sets: 3, reps: 10, weight: 0, rest_seconds: 75 },
      { name: 'Cadeira Flexora', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Panturrilha em Pé (Smith)', sets: 4, reps: 12, weight: 0, rest_seconds: 45 },
    ]},
  { id: 't_pro_upper_b', name: 'Upper Body B (Volume)', category: 'upper_lower', difficulty: 'intermediate', goal: 'hypertrophy', duration_minutes: 70, description: 'Superior com volume alto.', is_pro: true,
    exercises: [
      { name: 'Supino Inclinado (Halter)', sets: 4, reps: 10, weight: 0, rest_seconds: 90 },
      { name: 'Barra Fixa (Pronada)', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Crucifixo Inclinado (Halter)', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Remada Baixa (Cabo)', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Elevação Posterior (Halter)', sets: 3, reps: 15, weight: 0, rest_seconds: 45 },
      { name: 'Rosca Scott (Barra)', sets: 3, reps: 10, weight: 0, rest_seconds: 60 },
      { name: 'Skull Crusher', sets: 3, reps: 10, weight: 0, rest_seconds: 60 },
    ]},
  { id: 't_pro_lower_b', name: 'Lower Body B (Hipertrofia)', category: 'upper_lower', difficulty: 'intermediate', goal: 'hypertrophy', duration_minutes: 65, description: 'Inferior com foco em hipertrofia.', is_pro: true,
    exercises: [
      { name: 'Leg Press 45º', sets: 5, reps: 12, weight: 0, rest_seconds: 90 },
      { name: 'Levantamento Terra Romeno', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Agachamento Búlgaro', sets: 3, reps: 10, weight: 0, rest_seconds: 75 },
      { name: 'Cadeira Extensora', sets: 4, reps: 15, weight: 0, rest_seconds: 45 },
      { name: 'Mesa Flexora', sets: 4, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Panturrilha no Leg Press', sets: 4, reps: 15, weight: 0, rest_seconds: 45 },
    ]},

  // ----- Full Body (3 templates) -----
  { id: 't_pro_fullbody_4x', name: 'Full Body 4x (Avançado)', category: 'full_body', difficulty: 'advanced', goal: 'hypertrophy', duration_minutes: 70, description: 'Corpo todo, 4x por semana.', is_pro: true,
    exercises: [
      { name: 'Agachamento Front', sets: 4, reps: 8, weight: 0, rest_seconds: 120 },
      { name: 'Supino Reto (Barra)', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Levantamento Terra Romeno', sets: 4, reps: 8, weight: 0, rest_seconds: 120 },
      { name: 'Barra Fixa (Pronada)', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Desenvolvimento (Halter)', sets: 3, reps: 10, weight: 0, rest_seconds: 75 },
      { name: 'Prancha Frontal', sets: 3, reps: 60, weight: 0, rest_seconds: 45 },
    ]},
  { id: 't_pro_fullbody_cutting', name: 'Full Body Cutting (Emagrecer)', category: 'full_body', difficulty: 'intermediate', goal: 'weight_loss', duration_minutes: 50, description: 'Circuito rápido para queima calórica.', is_pro: true,
    exercises: [
      { name: 'Agachamento Goblet', sets: 3, reps: 15, weight: 0, rest_seconds: 30 },
      { name: 'Flexão de Braço', sets: 3, reps: 15, weight: 0, rest_seconds: 30 },
      { name: 'Remada Curvada (Halter)', sets: 3, reps: 15, weight: 0, rest_seconds: 30 },
      { name: 'Burpee', sets: 3, reps: 12, weight: 0, rest_seconds: 30 },
      { name: 'Mountain Climber', sets: 3, reps: 30, weight: 0, rest_seconds: 30 },
      { name: 'Prancha Frontal', sets: 3, reps: 45, weight: 0, rest_seconds: 30 },
    ]},
  { id: 't_pro_fullbody_minimal', name: 'Full Body Minimalista (3 ex)', category: 'full_body', difficulty: 'beginner', goal: 'strength', duration_minutes: 30, description: 'Apenas 3 exercícios. Ideal para tempo curto.', is_pro: true,
    exercises: [
      { name: 'Agachamento Livre (Barra)', sets: 5, reps: 5, weight: 0, rest_seconds: 150 },
      { name: 'Supino Reto (Barra)', sets: 5, reps: 5, weight: 0, rest_seconds: 150 },
      { name: 'Remada Curvada (Barra)', sets: 5, reps: 5, weight: 0, rest_seconds: 150 },
    ]},

  // ----- Bro Split (5 templates) -----
  { id: 't_pro_bro_chest', name: 'Bro Split — Peito', category: 'bro_split', difficulty: 'intermediate', goal: 'hypertrophy', duration_minutes: 60, description: 'Dia exclusivo de peito.', is_pro: true,
    exercises: [
      { name: 'Supino Reto (Barra)', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Supino Inclinado (Halter)', sets: 4, reps: 10, weight: 0, rest_seconds: 75 },
      { name: 'Supino Declinado (Halter)', sets: 3, reps: 12, weight: 0, rest_seconds: 75 },
      { name: 'Crucifixo Inclinado (Halter)', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Crossover Alto', sets: 3, reps: 15, weight: 0, rest_seconds: 45 },
      { name: 'Mergulho nas Paralelas (peito)', sets: 3, reps: 10, weight: 0, rest_seconds: 60 },
    ]},
  { id: 't_pro_bro_back', name: 'Bro Split — Costas', category: 'bro_split', difficulty: 'intermediate', goal: 'hypertrophy', duration_minutes: 65, description: 'Dia exclusivo de costas.', is_pro: true,
    exercises: [
      { name: 'Levantamento Terra Convencional', sets: 4, reps: 6, weight: 0, rest_seconds: 120 },
      { name: 'Barra Fixa (Pronada)', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Remada Curvada (Barra)', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Puxada Frontal (Pegada Aberta)', sets: 3, reps: 10, weight: 0, rest_seconds: 75 },
      { name: 'Remada Baixa (Cabo)', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Pullover (Halter)', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
    ]},
  { id: 't_pro_bro_legs', name: 'Bro Split — Pernas', category: 'bro_split', difficulty: 'intermediate', goal: 'hypertrophy', duration_minutes: 75, description: 'Dia exclusivo de pernas.', is_pro: true,
    exercises: [
      { name: 'Agachamento Livre (Barra)', sets: 5, reps: 8, weight: 0, rest_seconds: 120 },
      { name: 'Leg Press 45º', sets: 4, reps: 12, weight: 0, rest_seconds: 90 },
      { name: 'Cadeira Extensora', sets: 4, reps: 15, weight: 0, rest_seconds: 60 },
      { name: 'Stiff (Barra)', sets: 4, reps: 10, weight: 0, rest_seconds: 90 },
      { name: 'Mesa Flexora', sets: 4, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Panturrilha em Pé (Máquina)', sets: 5, reps: 15, weight: 0, rest_seconds: 45 },
    ]},
  { id: 't_pro_bro_shoulders', name: 'Bro Split — Ombros', category: 'bro_split', difficulty: 'intermediate', goal: 'hypertrophy', duration_minutes: 50, description: 'Dia exclusivo de ombros.', is_pro: true,
    exercises: [
      { name: 'Desenvolvimento Militar (Barra)', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Elevação Lateral (Halter)', sets: 4, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Elevação Frontal (Halter)', sets: 3, reps: 12, weight: 0, rest_seconds: 45 },
      { name: 'Elevação Posterior (Halter)', sets: 3, reps: 15, weight: 0, rest_seconds: 45 },
      { name: 'Encolhimento (Halter)', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Face Pull', sets: 3, reps: 15, weight: 0, rest_seconds: 45 },
    ]},
  { id: 't_pro_bro_arms', name: 'Bro Split — Braços (Bi+Tri)', category: 'bro_split', difficulty: 'intermediate', goal: 'hypertrophy', duration_minutes: 50, description: 'Dia exclusivo de braços.', is_pro: true,
    exercises: [
      { name: 'Rosca Direta (Barra)', sets: 4, reps: 10, weight: 0, rest_seconds: 60 },
      { name: 'Rosca Martelo', sets: 3, reps: 12, weight: 0, rest_seconds: 45 },
      { name: 'Rosca Scott (Barra)', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Tríceps Pulley (Corda)', sets: 4, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Tríceps Testa (EZ)', sets: 3, reps: 10, weight: 0, rest_seconds: 60 },
      { name: 'Mergulho no Banco', sets: 3, reps: 12, weight: 0, rest_seconds: 45 },
    ]},

  // ----- 5x5 / Strength (3 templates) -----
  { id: 't_pro_5x5_b', name: 'StrongLifts 5x5 — Workout B', category: '5x5', difficulty: 'beginner', goal: 'strength', duration_minutes: 45, description: 'Workout B do programa.', is_pro: true,
    exercises: [
      { name: 'Agachamento Livre (Barra)', sets: 5, reps: 5, weight: 0, rest_seconds: 180 },
      { name: 'Desenvolvimento Militar (Barra)', sets: 5, reps: 5, weight: 0, rest_seconds: 180 },
      { name: 'Levantamento Terra Convencional', sets: 1, reps: 5, weight: 0, rest_seconds: 240 },
    ]},
  { id: 't_pro_531_main', name: '5/3/1 — Dia de Força', category: '5x5', difficulty: 'advanced', goal: 'strength', duration_minutes: 60, description: 'Estrutura 5/3/1 (Wendler) — dia principal de Big 4.', is_pro: true,
    exercises: [
      { name: 'Agachamento Livre (Barra)', sets: 5, reps: 5, weight: 0, rest_seconds: 240 },
      { name: 'Stiff (Barra)', sets: 5, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Avanço (Halter)', sets: 3, reps: 10, weight: 0, rest_seconds: 75 },
      { name: 'Prancha Frontal', sets: 3, reps: 60, weight: 0, rest_seconds: 45 },
    ]},
  { id: 't_pro_powerlifting', name: 'Powerlifting — SBD', category: '5x5', difficulty: 'advanced', goal: 'strength', duration_minutes: 90, description: 'Squat + Bench + Deadlift no mesmo dia.', is_pro: true,
    exercises: [
      { name: 'Agachamento Livre (Barra)', sets: 5, reps: 3, weight: 0, rest_seconds: 240 },
      { name: 'Supino Reto (Barra)', sets: 5, reps: 3, weight: 0, rest_seconds: 180 },
      { name: 'Levantamento Terra Convencional', sets: 3, reps: 3, weight: 0, rest_seconds: 240 },
      { name: 'Supino Fechado', sets: 3, reps: 8, weight: 0, rest_seconds: 90 },
    ]},

  // ----- Calisthenics (3 templates) -----
  { id: 't_pro_cali_basic', name: 'Calistenia Iniciante', category: 'calisthenics', difficulty: 'beginner', goal: 'hypertrophy', duration_minutes: 40, description: 'Sem equipamento, em qualquer lugar.', is_pro: true,
    exercises: [
      { name: 'Flexão de Braço', sets: 4, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Agachamento (sem peso)', sets: 4, reps: 20, weight: 0, rest_seconds: 60 },
      { name: 'Barra Fixa (Pronada)', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Mergulho no Banco', sets: 4, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Prancha Frontal', sets: 3, reps: 45, weight: 0, rest_seconds: 30 },
      { name: 'Polichinelo', sets: 3, reps: 30, weight: 0, rest_seconds: 30 },
    ]},
  { id: 't_pro_cali_advanced', name: 'Calistenia Avançada', category: 'calisthenics', difficulty: 'advanced', goal: 'hypertrophy', duration_minutes: 55, description: 'Movimentos avançados de calistenia.', is_pro: true,
    exercises: [
      { name: 'Flexão Espartana', sets: 4, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Pistol Squat', sets: 4, reps: 6, weight: 0, rest_seconds: 90 },
      { name: 'Barra Fixa (Pronada)', sets: 5, reps: 10, weight: 0, rest_seconds: 90 },
      { name: 'Mergulho nas Paralelas', sets: 4, reps: 12, weight: 0, rest_seconds: 75 },
      { name: 'Handstand Push-Up', sets: 4, reps: 5, weight: 0, rest_seconds: 90 },
      { name: 'Dragon Flag', sets: 3, reps: 6, weight: 0, rest_seconds: 60 },
    ]},
  { id: 't_pro_cali_endurance', name: 'Calistenia — Resistência', category: 'calisthenics', difficulty: 'intermediate', goal: 'endurance', duration_minutes: 45, description: 'Foco em volume e resistência.', is_pro: true,
    exercises: [
      { name: 'Flexão de Braço', sets: 5, reps: 25, weight: 0, rest_seconds: 45 },
      { name: 'Agachamento (sem peso)', sets: 5, reps: 30, weight: 0, rest_seconds: 45 },
      { name: 'Burpee', sets: 5, reps: 15, weight: 0, rest_seconds: 45 },
      { name: 'Prancha Frontal', sets: 4, reps: 60, weight: 0, rest_seconds: 30 },
    ]},

  // ----- HIIT/Cardio (3 templates) -----
  { id: 't_pro_hiit_20', name: 'HIIT 20 minutos', category: 'cardio_hiit', difficulty: 'intermediate', goal: 'weight_loss', duration_minutes: 20, description: 'Treino intervalado intenso de 20min.', is_pro: true,
    exercises: [
      { name: 'Burpee', sets: 4, reps: 15, weight: 0, rest_seconds: 30 },
      { name: 'Mountain Climber', sets: 4, reps: 30, weight: 0, rest_seconds: 30 },
      { name: 'Polichinelo', sets: 4, reps: 40, weight: 0, rest_seconds: 30 },
      { name: 'Sprint', sets: 4, reps: 30, weight: 0, rest_seconds: 60 },
    ]},
  { id: 't_pro_hiit_tabata', name: 'Tabata Total Body', category: 'cardio_hiit', difficulty: 'advanced', goal: 'weight_loss', duration_minutes: 25, description: 'Protocolo Tabata: 20s on / 10s off.', is_pro: true,
    exercises: [
      { name: 'Burpee', sets: 8, reps: 12, weight: 0, rest_seconds: 10 },
      { name: 'Pular Corda', sets: 8, reps: 30, weight: 0, rest_seconds: 10 },
      { name: 'Agachamento Goblet', sets: 8, reps: 12, weight: 0, rest_seconds: 10 },
      { name: 'Mountain Climber', sets: 8, reps: 25, weight: 0, rest_seconds: 10 },
    ]},
  { id: 't_pro_cardio_steady', name: 'Cardio Steady (Esteira)', category: 'cardio_hiit', difficulty: 'beginner', goal: 'endurance', duration_minutes: 45, description: 'Cardio em estado estável para queima.', is_pro: true,
    exercises: [
      { name: 'Esteira (Caminhada)', sets: 1, reps: 1, weight: 0, rest_seconds: 0 },
      { name: 'Esteira (Corrida)', sets: 1, reps: 1, weight: 0, rest_seconds: 0 },
    ]},

  // ----- Specialty (6 templates) -----
  { id: 't_pro_glutes_advanced', name: 'Glúteos Avançado', category: 'specialty', difficulty: 'advanced', goal: 'hypertrophy', duration_minutes: 60, description: 'Foco máximo em glúteos.', is_pro: true,
    exercises: [
      { name: 'Hip Thrust (Barra)', sets: 5, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Hip Thrust Unilateral', sets: 4, reps: 10, weight: 0, rest_seconds: 60 },
      { name: 'Cadeira Abdutora', sets: 4, reps: 20, weight: 0, rest_seconds: 45 },
      { name: 'Romeno Unilateral', sets: 3, reps: 10, weight: 0, rest_seconds: 75 },
      { name: 'Coice na Polia', sets: 4, reps: 15, weight: 0, rest_seconds: 45 },
      { name: 'Frog Pump', sets: 3, reps: 25, weight: 0, rest_seconds: 30 },
    ]},
  { id: 't_pro_back_focus', name: 'Costas Largas', category: 'specialty', difficulty: 'intermediate', goal: 'hypertrophy', duration_minutes: 60, description: 'Maximizar largura e densidade da costa.', is_pro: true,
    exercises: [
      { name: 'Barra Fixa (Pegada Aberta)', sets: 5, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Puxada Frontal (Pegada Aberta)', sets: 4, reps: 10, weight: 0, rest_seconds: 75 },
      { name: 'Remada Cavalinho', sets: 4, reps: 10, weight: 0, rest_seconds: 75 },
      { name: 'Pullover na Polia', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Face Pull', sets: 3, reps: 15, weight: 0, rest_seconds: 45 },
    ]},
  { id: 't_pro_chest_focus', name: 'Peito Volume Extremo', category: 'specialty', difficulty: 'advanced', goal: 'hypertrophy', duration_minutes: 65, description: 'Volume máximo no peito.', is_pro: true,
    exercises: [
      { name: 'Supino Reto (Halter)', sets: 5, reps: 8, weight: 0, rest_seconds: 90 },
      { name: 'Supino Inclinado (Barra)', sets: 4, reps: 10, weight: 0, rest_seconds: 90 },
      { name: 'Crucifixo Reto (Halter)', sets: 4, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Peck Deck (Voador)', sets: 4, reps: 15, weight: 0, rest_seconds: 45 },
      { name: 'Crossover Alto', sets: 3, reps: 15, weight: 0, rest_seconds: 45 },
    ]},
  { id: 't_pro_arms_focus', name: 'Braços Massivos', category: 'specialty', difficulty: 'intermediate', goal: 'hypertrophy', duration_minutes: 55, description: 'Bi + Tri com foco em volume.', is_pro: true,
    exercises: [
      { name: 'Rosca Direta (Barra)', sets: 4, reps: 10, weight: 0, rest_seconds: 60 },
      { name: 'Rosca Scott (Halter)', sets: 4, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Rosca Martelo na Corda', sets: 3, reps: 15, weight: 0, rest_seconds: 45 },
      { name: 'Tríceps Pulley (Corda)', sets: 4, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Tríceps Francês na Polia', sets: 4, reps: 12, weight: 0, rest_seconds: 60 },
      { name: 'Skull Crusher', sets: 3, reps: 10, weight: 0, rest_seconds: 60 },
    ]},
  { id: 't_pro_shoulders_3d', name: 'Ombros 3D', category: 'specialty', difficulty: 'intermediate', goal: 'hypertrophy', duration_minutes: 50, description: 'Trabalha as 3 cabeças do deltóide.', is_pro: true,
    exercises: [
      { name: 'Arnold Press', sets: 4, reps: 10, weight: 0, rest_seconds: 75 },
      { name: 'Elevação Lateral na Polia', sets: 4, reps: 15, weight: 0, rest_seconds: 45 },
      { name: 'Elevação Frontal (Anilha)', sets: 3, reps: 12, weight: 0, rest_seconds: 45 },
      { name: 'Crucifixo Inverso', sets: 4, reps: 15, weight: 0, rest_seconds: 45 },
      { name: 'Encolhimento (Barra)', sets: 3, reps: 12, weight: 0, rest_seconds: 60 },
    ]},
  { id: 't_pro_abs_core', name: 'Core de Aço', category: 'specialty', difficulty: 'intermediate', goal: 'hypertrophy', duration_minutes: 30, description: 'Treino completo de core.', is_pro: true,
    exercises: [
      { name: 'Cable Crunch', sets: 4, reps: 15, weight: 0, rest_seconds: 45 },
      { name: 'Elevação de Pernas (Suspenso)', sets: 4, reps: 12, weight: 0, rest_seconds: 45 },
      { name: 'Russian Twist', sets: 3, reps: 30, weight: 0, rest_seconds: 30 },
      { name: 'Prancha Lateral', sets: 3, reps: 45, weight: 0, rest_seconds: 30 },
      { name: 'Ab Wheel (Roda Abdominal)', sets: 3, reps: 10, weight: 0, rest_seconds: 60 },
    ]},
];

export const TEMPLATE_CATEGORIES = [
  { id: 'all', name: 'Todos', emoji: '🎯' },
  { id: 'full_body', name: 'Full Body', emoji: '💪' },
  { id: 'ppl', name: 'PPL', emoji: '🔥' },
  { id: 'upper_lower', name: 'Upper/Lower', emoji: '⚖️' },
  { id: 'bro_split', name: 'Bro Split', emoji: '🏋️' },
  { id: '5x5', name: '5x5 / Força', emoji: '🦴' },
  { id: 'calisthenics', name: 'Calistenia', emoji: '🤸' },
  { id: 'cardio_hiit', name: 'HIIT/Cardio', emoji: '🏃' },
  { id: 'specialty', name: 'Especiais', emoji: '✨' },
];
