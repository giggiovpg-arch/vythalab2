import { Alert } from 'react-native';
import type { Router } from 'expo-router';

/**
 * Inspect a fetch Response and, if the backend returned a 403 with a known
 * Pro-only error code, prompt the user to upgrade. Returns true if a paywall
 * was shown so the caller can short-circuit its own error handling.
 */
export async function handleProGate(res: Response, router: Router): Promise<boolean> {
  if (res.status !== 403) return false;
  let detail = '';
  try {
    const data = await res.clone().json();
    detail = data?.detail || '';
  } catch {
    return false;
  }
  if (detail === 'AI_LIMIT_REACHED') {
    Alert.alert(
      'Limite diário atingido',
      'Você usou suas 3 gerações de IA gratuitas hoje. Vire Pro para gerações ilimitadas!',
      [
        { text: 'Agora não', style: 'cancel' },
        { text: 'Ver Pro', onPress: () => router.push('/paywall') },
      ],
    );
    return true;
  }
  if (detail === 'WORKOUT_LIMIT_REACHED') {
    Alert.alert(
      'Limite de treinos atingido',
      'O plano gratuito permite até 3 treinos salvos. Vire Pro para treinos ilimitados!',
      [
        { text: 'Agora não', style: 'cancel' },
        { text: 'Ver Pro', onPress: () => router.push('/paywall') },
      ],
    );
    return true;
  }
  if (detail === 'PRO_ONLY') {
    Alert.alert(
      'Recurso exclusivo Pro',
      'Esta funcionalidade está disponível apenas para assinantes do VythaLab Pro.',
      [
        { text: 'Agora não', style: 'cancel' },
        { text: 'Ver Pro', onPress: () => router.push('/paywall') },
      ],
    );
    return true;
  }
  return false;
}
