import { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import PulseGlow from './PulseGlow';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

type ItemType = 'workout' | 'running' | 'rest';

interface Item {
  type: ItemType;
  workout_id?: string;
  workout_name?: string;
  workout?: any;
}

interface Props {
  refreshKey?: number;
}

export default function TodaysTraining({ refreshKey }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [item, setItem] = useState<Item | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/schedule/today`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setItem(data.item || null);
      } else {
        setItem(null);
      }
    } catch (e) {
      setItem(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  if (loading) {
    return (
      <View style={[styles.card, styles.cardLoading]}>
        <ActivityIndicator color="#FFF" />
      </View>
    );
  }

  // No schedule set for today
  if (!item) {
    return (
      <TouchableOpacity
        testID="todays-empty"
        onPress={() => router.push('/calendar')}
        style={styles.emptyCard}
        activeOpacity={0.85}
      >
        <View style={styles.emptyIcon}>
          <Ionicons name="calendar-outline" size={20} color="#A1A1AA" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.emptyTitle}>Sem treino agendado hoje</Text>
          <Text style={styles.emptySub}>Monte sua rotina no Calendário</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color="#52525B" />
      </TouchableOpacity>
    );
  }

  // Rest day
  if (item.type === 'rest') {
    return (
      <View style={[styles.card, { backgroundColor: '#18181B', borderColor: '#27272A' }]}>
        <View style={styles.topRow}>
          <View style={styles.pill}>
            <Text style={styles.pillText}>TREINO DE HOJE</Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/calendar')} testID="todays-edit">
            <Ionicons name="create-outline" size={16} color="#71717A" />
          </TouchableOpacity>
        </View>
        <View style={styles.restRow}>
          <Text style={styles.restEmoji}>😴</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>Dia de Descanso</Text>
            <Text style={styles.sub}>Recuperação também é treino.</Text>
          </View>
        </View>
      </View>
    );
  }

  // Running
  if (item.type === 'running') {
    return (
      <View style={[styles.card, { backgroundColor: '#0B2014', borderColor: '#22C55E40' }]}>
        <View style={styles.topRow}>
          <View style={[styles.pill, { backgroundColor: '#22C55E' }]}>
            <Text style={[styles.pillText, { color: '#000' }]}>TREINO DE HOJE</Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/calendar')} testID="todays-edit">
            <Ionicons name="create-outline" size={16} color="#A1A1AA" />
          </TouchableOpacity>
        </View>
        <View style={styles.mainRow}>
          <View style={styles.iconWrap}>
            <Ionicons name="walk" size={26} color="#22C55E" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>Corrida</Text>
            <Text style={styles.sub}>Cardio + GPS</Text>
          </View>
          <TouchableOpacity
            testID="start-running-today"
            style={[styles.startBtn, { backgroundColor: '#22C55E' }]}
            onPress={() => router.push('/(tabs)/running')}
          >
            <Ionicons name="play" size={13} color="#000" />
            <Text style={[styles.startBtnText, { color: '#000' }]}>Iniciar</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // Workout
  const startWorkout = () => {
    if (!item.workout) {
      router.push('/(tabs)/workouts');
      return;
    }
    router.push({
      pathname: '/workout-execution',
      params: { workout: JSON.stringify(item.workout) },
    });
  };

  const exerciseCount = item.workout?.exercises?.length || 0;

  return (
    <View style={[styles.card, { backgroundColor: '#0A0A0A', borderColor: '#27272A' }]}>
      <View style={styles.topRow}>
        <View style={styles.pill}>
          <Text style={styles.pillText}>TREINO DE HOJE</Text>
        </View>
        <TouchableOpacity onPress={() => router.push('/calendar')} testID="todays-edit">
          <Ionicons name="create-outline" size={16} color="#71717A" />
        </TouchableOpacity>
      </View>
      <View style={styles.mainRow}>
        <View style={styles.iconWrap}>
          <Ionicons name="barbell" size={26} color="#FFF" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>{item.workout_name || 'Treino'}</Text>
          <Text style={styles.sub}>
            {exerciseCount > 0 ? `${exerciseCount} exercícios` : 'Toque para começar'}
          </Text>
        </View>
        <PulseGlow color="#FFFFFF">
          <TouchableOpacity testID="start-workout-today" style={styles.startBtn} onPress={startWorkout}>
            <Ionicons name="play" size={13} color="#000" />
            <Text style={styles.startBtnText}>Iniciar</Text>
          </TouchableOpacity>
        </PulseGlow>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, padding: 14, marginBottom: 16, borderWidth: 1 },
  cardLoading: { backgroundColor: '#0A0A0A', borderColor: '#27272A', alignItems: 'center', paddingVertical: 24 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  pill: { backgroundColor: '#FFD400', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 5 },
  pillText: { color: '#000', fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  mainRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconWrap: { width: 48, height: 48, borderRadius: 12, backgroundColor: '#18181B', alignItems: 'center', justifyContent: 'center' },
  name: { color: '#FFF', fontSize: 15, fontWeight: '800' },
  sub: { color: '#71717A', fontSize: 11, marginTop: 2, fontWeight: '600' },
  startBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#FFF', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  startBtnText: { color: '#000', fontSize: 12, fontWeight: '800' },
  restRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  restEmoji: { fontSize: 30 },

  // Empty state
  emptyCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#0A0A0A', borderRadius: 14, borderWidth: 1, borderColor: '#27272A', padding: 14, marginBottom: 16, borderStyle: 'dashed' },
  emptyIcon: { width: 38, height: 38, borderRadius: 10, backgroundColor: '#18181B', alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  emptySub: { color: '#71717A', fontSize: 11, marginTop: 2 },
});
