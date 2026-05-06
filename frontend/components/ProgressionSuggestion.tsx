import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../context/AuthContext';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Suggestion {
  type: 'first_time' | 'increase' | 'increase_conservative' | 'maintain' | 'decrease' | 'deload';
  suggested_weight: number | null;
  suggested_reps: number | null;
  alternative: { weight: number; reps: number } | null;
  confidence: 'high' | 'medium' | 'low';
  reason: string;
  history_count: number;
  last?: { weight: number; reps: number; avg_rpe: number | null };
}

interface Props {
  exerciseName: string;
  onApply?: (weight: number, reps: number) => void;
}

const TYPE_META: Record<Suggestion['type'], { color: string; bg: string; icon: any; label: string }> = {
  increase: { color: '#22C55E', bg: '#0E2D17', icon: 'trending-up', label: 'Subir peso' },
  increase_conservative: { color: '#22C55E', bg: '#0E2D17', icon: 'trending-up', label: 'Aumento leve' },
  maintain: { color: '#3B82F6', bg: '#0F1F3A', icon: 'remove', label: 'Manter' },
  decrease: { color: '#FACC15', bg: '#2D2611', icon: 'trending-down', label: 'Repetir' },
  deload: { color: '#A855F7', bg: '#1D1230', icon: 'refresh', label: 'Deload' },
  first_time: { color: '#71717A', bg: '#1A1A1D', icon: 'sparkles', label: 'Primeira vez' },
};

export default function ProgressionSuggestion({ exerciseName, onApply }: Props) {
  const router = useRouter();
  const { user } = useAuth();
  const isPro = !!user?.is_pro;
  const [data, setData] = useState<Suggestion | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!isPro || !exerciseName) {
      setLoading(false);
      return;
    }
    load();
  }, [exerciseName, isPro]);

  const load = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/ai/next-set-suggestion`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ exercise_name: exerciseName }),
      });
      if (res.ok) {
        setData(await res.json());
      } else {
        setError(true);
      }
    } catch (e) {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  // Free user: locked teaser
  if (!isPro) {
    return (
      <TouchableOpacity
        onPress={() => router.push('/paywall')}
        style={styles.lockedCard}
        activeOpacity={0.85}
      >
        <View style={styles.lockedIcon}>
          <Ionicons name="sparkles" size={16} color="#000" />
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.lockedHead}>
            <Text style={styles.lockedTitle}>Sugestão IA Pro</Text>
            <Ionicons name="lock-closed" size={12} color="#000" />
          </View>
          <Text style={styles.lockedSub}>
            Receba sugestão de peso/reps baseada no seu RPE
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color="#000" />
      </TouchableOpacity>
    );
  }

  if (loading) return null;
  if (error || !data) return null;
  if (data.type === 'first_time') {
    return (
      <View style={[styles.card, { backgroundColor: '#1A1A1D', borderColor: '#27272A' }]}>
        <Ionicons name="sparkles" size={16} color="#A1A1AA" />
        <Text style={styles.firstText}>Primeira vez fazendo <Text style={{ fontWeight: '900' }}>{exerciseName}</Text>. Comece confortável e foque na forma.</Text>
      </View>
    );
  }

  const meta = TYPE_META[data.type];
  return (
    <View style={[styles.card, { backgroundColor: meta.bg, borderColor: meta.color + '50' }]}>
      <View style={styles.headRow}>
        <View style={styles.titleRow}>
          <Ionicons name={meta.icon} size={14} color={meta.color} />
          <Text style={[styles.title, { color: meta.color }]}>{meta.label}</Text>
        </View>
        <View style={styles.proPill}>
          <Ionicons name="sparkles" size={9} color="#000" />
          <Text style={styles.proPillText}>IA</Text>
        </View>
      </View>
      <Text style={styles.suggestionLine}>
        <Text style={styles.bigW}>{data.suggested_weight}</Text>
        <Text style={styles.kg}>kg</Text>
        <Text style={styles.x}>  ×  </Text>
        <Text style={styles.bigR}>{data.suggested_reps}</Text>
        <Text style={styles.kg}> reps</Text>
      </Text>
      {data.alternative && (
        <Text style={styles.altLine}>
          ou {data.alternative.weight}kg × {data.alternative.reps} reps
        </Text>
      )}
      <Text style={styles.reason}>{data.reason}</Text>
      {onApply && data.suggested_weight !== null && data.suggested_reps !== null && (
        <TouchableOpacity
          onPress={() => onApply(data.suggested_weight!, data.suggested_reps!)}
          style={[styles.applyBtn, { borderColor: meta.color }]}
        >
          <Text style={[styles.applyText, { color: meta.color }]}>Aplicar</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  firstText: { color: '#A1A1AA', fontSize: 12, flex: 1, marginLeft: 8 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  title: { fontSize: 11, fontWeight: '900', letterSpacing: 0.5, textTransform: 'uppercase' },
  proPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFD400', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 5, gap: 2 },
  proPillText: { color: '#000', fontSize: 9, fontWeight: '900' },
  suggestionLine: { color: '#FFFFFF', marginBottom: 4 },
  bigW: { fontSize: 28, fontWeight: '900', letterSpacing: -1 },
  kg: { fontSize: 13, color: '#A1A1AA', fontWeight: '700' },
  x: { color: '#52525B', fontSize: 16, fontWeight: '700' },
  bigR: { fontSize: 22, fontWeight: '900', letterSpacing: -0.5 },
  altLine: { color: '#71717A', fontSize: 11, marginBottom: 6 },
  reason: { color: '#A1A1AA', fontSize: 11, fontStyle: 'italic', marginTop: 4 },
  applyBtn: { borderWidth: 1, borderRadius: 8, paddingVertical: 8, alignItems: 'center', marginTop: 10 },
  applyText: { fontSize: 12, fontWeight: '900', letterSpacing: 0.3 },

  // Locked Pro teaser
  lockedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFD400',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  lockedIcon: { width: 30, height: 30, borderRadius: 8, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' },
  lockedHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  lockedTitle: { color: '#000', fontSize: 13, fontWeight: '900' },
  lockedSub: { color: '#000', fontSize: 11, opacity: 0.7, marginTop: 2 },
});
