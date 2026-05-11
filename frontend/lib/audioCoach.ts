/**
 * VythaLab — Audio Coach (TTS via expo-speech).
 * Pro feature (frontend-only). Provides voice prompts during workouts:
 *   - Set complete
 *   - Rest timer warnings (10s, "go!")
 *   - Motivational nudges
 *   - Cardio target reached
 *
 * Persistence: AsyncStorage flag `audio_coach_enabled` (default false).
 * Pro gating: caller should check is_pro before enabling.
 */
import * as Speech from 'expo-speech';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'audio_coach_enabled';

let cached: boolean | null = null;

export async function isAudioCoachEnabled(): Promise<boolean> {
  if (cached !== null) return cached;
  try {
    const v = await AsyncStorage.getItem(STORAGE_KEY);
    cached = v === '1';
  } catch {
    cached = false;
  }
  return cached;
}

export async function setAudioCoachEnabled(on: boolean): Promise<void> {
  cached = on;
  await AsyncStorage.setItem(STORAGE_KEY, on ? '1' : '0');
}

const PHRASES = {
  setComplete: [
    'Boa! Série completa.',
    'Mandou bem!',
    'Excelente! Próxima.',
    'Isso aí, série feita.',
  ],
  restStart: [
    'Descanso iniciado.',
    'Recupera o fôlego.',
  ],
  rest10: [
    'Dez segundos.',
  ],
  rest3: [
    'Três... dois... um... vamos!',
  ],
  restDone: [
    'Bora pra próxima!',
    'Vamos com tudo!',
    'Hora de voltar.',
  ],
  cardioStart: [
    'Bora! Começa quando estiver pronto.',
  ],
  cardioHalfway: [
    'Metade do caminho. Continua firme.',
  ],
  cardioTargetReached: [
    'Meta batida! Parabéns!',
  ],
  motivational: [
    'Você é forte. Continua.',
    'Foco e disciplina.',
    'Cada rep conta.',
    'Confia no processo.',
  ],
};

function pick(arr: string[]): string {
  return arr[Math.floor(Math.random() * arr.length)];
}

async function speak(text: string) {
  if (!(await isAudioCoachEnabled())) return;
  try {
    // Stop anything currently speaking to avoid overlap
    Speech.stop();
    Speech.speak(text, {
      language: 'pt-BR',
      rate: 1.05,
      pitch: 1.0,
    });
  } catch {
    /* silent — coach should never break the flow */
  }
}

// Public API
export const audioCoach = {
  setComplete: () => speak(pick(PHRASES.setComplete)),
  restStart: (seconds: number) => speak(`${pick(PHRASES.restStart)} ${seconds} segundos.`),
  rest10: () => speak(pick(PHRASES.rest10)),
  rest3: () => speak(pick(PHRASES.rest3)),
  restDone: () => speak(pick(PHRASES.restDone)),
  cardioStart: () => speak(pick(PHRASES.cardioStart)),
  cardioHalfway: () => speak(pick(PHRASES.cardioHalfway)),
  cardioTargetReached: () => speak(pick(PHRASES.cardioTargetReached)),
  motivational: () => speak(pick(PHRASES.motivational)),
  custom: (text: string) => speak(text),
};
