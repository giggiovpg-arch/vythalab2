/**
 * VythaLab — Cardio detection & helpers.
 * Centraliza a lógica que decide se um exercício é cardio/corpo-inteiro
 * (timer-based) em vez de força (sets×reps×weight).
 */

export const CARDIO_EXERCISES = [
  // Aeróbicos
  'Esteira', 'Bicicleta', 'Bicicleta Ergométrica', 'Elíptico', 'Pular Corda',
  'Corrida', 'Caminhada', 'Corrida na Esteira', 'Spinning', 'Remo Ergométrico',
  'Escada', 'Stair Master', 'Stepper', 'Natação',
];

export const FULL_BODY_EXERCISES = [
  // Corpo inteiro / functional bodyweight
  'Burpee', 'Mountain Climber', 'Jumping Jacks', 'Polichinelo',
  'Agachamento com Salto', 'Flexão com Salto', 'Prancha Dinâmica',
  'Box Jump', 'Kettlebell Swing', 'Thruster', 'Wall Ball',
  'Devil Press', 'Bear Crawl', 'Caranguejo', 'Lunge Jump',
  'High Knees', 'Skater Jumps', 'Sprawl', 'Battle Rope',
];

const ALL_TIMER_EXERCISES = [
  ...CARDIO_EXERCISES,
  ...FULL_BODY_EXERCISES,
].map((n) => n.toLowerCase().trim());

/**
 * Retorna true se o exercício deve usar UI de timer (cardio ou corpo-inteiro
 * funcional) em vez do tradicional sets×reps×weight.
 */
export function isTimerBasedExercise(exerciseName: string): boolean {
  if (!exerciseName) return false;
  const n = exerciseName.toLowerCase().trim();
  // Match exato ou parcial (ex: "Corrida na Esteira" inclui "esteira")
  return ALL_TIMER_EXERCISES.some(
    (cardio) => n === cardio || n.includes(cardio),
  );
}

/**
 * Retorna true só pros cardio puros (não inclui corpo-inteiro).
 * Útil pra distinguir entre corrida x burpee.
 */
export function isPureCardio(exerciseName: string): boolean {
  if (!exerciseName) return false;
  const n = exerciseName.toLowerCase().trim();
  return CARDIO_EXERCISES.some(
    (cardio) => n === cardio.toLowerCase() || n.includes(cardio.toLowerCase()),
  );
}

/** Formata segundos em mm:ss */
export function formatDuration(s: number): string {
  if (s < 0) s = 0;
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
}

/**
 * Estima calorias queimadas baseado no tipo de cardio e duração.
 * Fórmula simplificada baseada em MET médio.
 */
export function estimateCardioCalories(
  exerciseName: string,
  durationSeconds: number,
  weightKg: number = 70,
): number {
  const n = (exerciseName || '').toLowerCase();
  let met = 6; // padrão moderado
  if (n.includes('corrida') || n.includes('esteira')) met = 9.8;
  else if (n.includes('bicicleta') || n.includes('spinning')) met = 7.5;
  else if (n.includes('elíptico')) met = 5;
  else if (n.includes('pular corda')) met = 12;
  else if (n.includes('caminhada')) met = 3.5;
  else if (n.includes('burpee')) met = 10;
  else if (n.includes('mountain') || n.includes('jumping')) met = 8;
  else if (n.includes('remo')) met = 7;
  // kcal = MET * weight(kg) * hours
  return Math.round((met * weightKg * (durationSeconds / 3600)));
}
