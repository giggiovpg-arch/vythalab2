/**
 * VythaLab — Detalhes da atividade do calendário.
 * Hero · Stats · Descrição · Ações (Editar / Marcar concluída) · Próximas
 * atividades · Botão de remover.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  StatusBar,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SafeScreen from '../components/SafeScreen';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
type ItemType = 'workout' | 'running' | 'rest';

interface ScheduleItem {
  type: ItemType;
  workout_id?: string;
  workout_name?: string;
}

const DAYS: { key: DayKey; short: string; full: string }[] = [
  { key: 'mon', short: 'SEG', full: 'Segunda-feira' },
  { key: 'tue', short: 'TER', full: 'Terça-feira' },
  { key: 'wed', short: 'QUA', full: 'Quarta-feira' },
  { key: 'thu', short: 'QUI', full: 'Quinta-feira' },
  { key: 'fri', short: 'SEX', full: 'Sexta-feira' },
  { key: 'sat', short: 'SÁB', full: 'Sábado' },
  { key: 'sun', short: 'DOM', full: 'Domingo' },
];

const TYPE_META: Record<
  ItemType,
  {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    color: string;
    duration: string;
    intensity: string;
    category: string;
    description: string;
  }
> = {
  workout: {
    icon: 'barbell',
    label: 'Treino',
    color: '#3B82F6',
    duration: '60 min',
    intensity: 'Forte',
    category: 'Força',
    description: 'Treino de musculação para ganho de força e massa muscular.',
  },
  running: {
    icon: 'walk',
    label: 'Corrida',
    color: '#00F5B0',
    duration: '30 min',
    intensity: 'Leve',
    category: 'Cardio',
    description:
      'Corrida leve para melhorar a resistência cardiovascular e aumentar o gasto calórico.',
  },
  rest: {
    icon: 'moon',
    label: 'Descanso',
    color: '#C084FC',
    duration: '—',
    intensity: 'Mínima',
    category: 'Recuperação',
    description: 'Dia de recuperação ativa. Alongamento, mobilidade e sono são treino também.',
  },
};

function getWeekDates(): Record<DayKey, number> {
  const now = new Date();
  const dow = now.getDay();
  const offsetToMonday = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(now);
  monday.setDate(now.getDate() + offsetToMonday);
  const out: Partial<Record<DayKey, number>> = {};
  const order: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  order.forEach((k, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    out[k] = d.getDate();
  });
  return out as Record<DayKey, number>;
}

export default function CalendarDetailsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    day?: string;
    full?: string;
    date?: string;
    type?: string;
    workout_name?: string;
  }>();

  const dayKey = (params.day as DayKey) || 'mon';
  const fullName = params.full || DAYS.find((d) => d.key === dayKey)?.full || '';
  const dateNum = params.date ? Number(params.date) : 1;
  const itemType = (params.type as ItemType) || 'workout';
  const workoutName = params.workout_name || '';

  const meta = TYPE_META[itemType];
  const weekDates = useMemo(getWeekDates, []);

  const [schedule, setSchedule] = useState<Record<DayKey, ScheduleItem | null> | null>(null);
  const [loading, setLoading] = useState(true);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const token = await AsyncStorage.getItem('session_token');
        const res = await fetch(`${BACKEND_URL}/api/schedule`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setSchedule(data.schedule || null);
        }
      } catch (e) {
        console.log('schedule fetch err', e);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const heroTitle =
    itemType === 'workout' ? workoutName || 'Treino' : meta.label;

  const headerLabel = `${fullName.split('-')[0].trim()}, ${dateNum}`;

  const removeActivity = async () => {
    Alert.alert('Remover atividade', `Remover ${heroTitle} de ${fullName}?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Remover',
        style: 'destructive',
        onPress: async () => {
          setRemoving(true);
          try {
            const token = await AsyncStorage.getItem('session_token');
            const current = schedule || {
              mon: null, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null,
            };
            const next = { ...current, [dayKey]: null };
            await fetch(`${BACKEND_URL}/api/schedule`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({ schedule: next, repeat_weekly: true }),
            });
            router.back();
          } catch {
            Alert.alert('Erro', 'Falha ao remover atividade');
          } finally {
            setRemoving(false);
          }
        },
      },
    ]);
  };

  const goToWorkout = () => {
    if (itemType === 'workout') {
      router.push('/(tabs)/workouts');
    } else if (itemType === 'running') {
      router.push('/(tabs)/running');
    } else {
      Alert.alert('Descanso', 'Aproveite o dia de recuperação 😴');
    }
  };

  // Próximas atividades (próximos 4 dias após este)
  const order: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const idx = order.indexOf(dayKey);
  const nextDays: DayKey[] = [];
  for (let i = 1; i <= 4; i++) {
    nextDays.push(order[(idx + i) % 7]);
  }

  return (
    <SafeScreen includeBottom>
      <StatusBar barStyle="light-content" />
      <LinearGradient colors={['#020617', '#000000', '#020617']} style={StyleSheet.absoluteFill} />

      <ScrollView contentContainerStyle={s.scrollContent} showsVerticalScrollIndicator={false}>
        {/* HEADER */}
        <View style={s.headerBar}>
          <TouchableOpacity onPress={() => router.back()} style={s.iconBtn} testID="cd-back">
            <Ionicons name="chevron-back" size={22} color="#FFF" />
          </TouchableOpacity>

          <Text style={s.headerTitle}>{headerLabel}</Text>

          <TouchableOpacity style={s.iconBtn}>
            <Ionicons name="ellipsis-vertical" size={22} color="#FFF" />
          </TouchableOpacity>
        </View>

        {/* HERO */}
        <View style={s.heroWrap}>
          <LinearGradient
            colors={[`${meta.color}33`, `${meta.color}05`]}
            style={s.heroIconCircle}
          >
            <Ionicons name={meta.icon} size={56} color={meta.color} />
          </LinearGradient>
          <Text style={s.heroTitle}>{heroTitle}</Text>
          <Text style={s.heroSub}>
            <Text style={[s.heroSubAccent, { color: meta.color }]}>{meta.duration}</Text>
            {`  •  ${meta.category}`}
          </Text>
        </View>

        {/* STATS */}
        <LinearGradient
          colors={['rgba(255,255,255,0.06)', 'rgba(255,255,255,0.03)']}
          style={s.statsCard}
        >
          <View style={s.statsRow}>
            <View style={s.statCol}>
              <Ionicons name="time-outline" size={26} color="#A1A1AA" />
              <Text style={s.statLabel}>Duração</Text>
              <Text style={s.statVal}>{meta.duration}</Text>
            </View>

            <View style={s.statDivider} />

            <View style={s.statCol}>
              <Ionicons name="speedometer-outline" size={26} color="#A1A1AA" />
              <Text style={s.statLabel}>Intensidade</Text>
              <Text style={s.statVal}>{meta.intensity}</Text>
            </View>

            <View style={s.statDivider} />

            <View style={s.statCol}>
              <Ionicons name="footsteps-outline" size={26} color="#A1A1AA" />
              <Text style={s.statLabel}>Tipo</Text>
              <Text style={s.statVal}>{meta.category}</Text>
            </View>
          </View>
        </LinearGradient>

        {/* DESCRIPTION */}
        <Text style={s.sectionTitle}>Descrição</Text>
        <Text style={s.descText}>{meta.description}</Text>

        {/* ACTIONS */}
        <Text style={s.sectionTitle}>Ações</Text>
        <View style={s.actionsRow}>
          <TouchableOpacity style={{ flex: 1 }} onPress={goToWorkout} activeOpacity={0.85}>
            <LinearGradient
              colors={['rgba(255,255,255,0.06)', 'rgba(255,255,255,0.03)']}
              style={s.actionCard}
            >
              <Ionicons name="pencil" size={28} color="#E4E4E7" />
              <Text style={s.actionText}>Iniciar atividade</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity
            style={{ flex: 1 }}
            onPress={() => Alert.alert('Concluído', `${heroTitle} marcada como concluída!`)}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={['rgba(0,245,176,0.15)', 'rgba(0,245,176,0.05)']}
              style={[s.actionCard, { borderColor: 'rgba(0,245,176,0.30)' }]}
            >
              <Ionicons name="checkmark-circle" size={28} color="#00F5B0" />
              <Text style={[s.actionText, { color: '#00F5B0' }]}>Marcar concluída</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>

        {/* NEXT ACTIVITIES */}
        <Text style={s.sectionTitle}>Próximas atividades</Text>

        {loading ? (
          <View style={{ paddingVertical: 30, alignItems: 'center' }}>
            <ActivityIndicator color="#00F5B0" />
          </View>
        ) : (
          nextDays.map((dk) => {
            const item = schedule?.[dk] || null;
            const dInfo = DAYS.find((d) => d.key === dk)!;
            const m = item ? TYPE_META[item.type] : null;
            const title = item
              ? item.type === 'workout'
                ? item.workout_name || 'Treino'
                : m!.label
              : 'Sem atividade';
            const sub = item ? (item.type === 'workout' ? 'Musculação' : m!.description) : 'Toque para agendar';
            const color = m?.color || '#71717A';

            return (
              <TouchableOpacity
                key={dk}
                style={{ marginBottom: 12 }}
                onPress={() => {
                  if (item) {
                    router.replace({
                      pathname: '/calendar-details',
                      params: {
                        day: dk,
                        full: dInfo.full,
                        date: String(weekDates[dk]),
                        type: item.type,
                        workout_name: item.workout_name || '',
                      },
                    });
                  } else {
                    router.back();
                  }
                }}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={['rgba(255,255,255,0.06)', 'rgba(255,255,255,0.03)']}
                  style={s.nextCard}
                >
                  <View
                    style={[
                      s.nextDateBadge,
                      { backgroundColor: `${color}1A`, borderColor: `${color}40` },
                    ]}
                  >
                    <Text style={s.nextDateShort}>{dInfo.short}</Text>
                    <Text style={s.nextDateNum}>{weekDates[dk]}</Text>
                  </View>

                  <View style={{ flex: 1, marginLeft: 14 }}>
                    <Text style={[s.nextTitle, { color }]}>{title}</Text>
                    <Text style={s.nextSub}>{sub}</Text>
                  </View>

                  <Ionicons name="chevron-forward" size={22} color="#A1A1AA" />
                </LinearGradient>
              </TouchableOpacity>
            );
          })
        )}

        {/* REMOVE BUTTON */}
        <TouchableOpacity
          onPress={removeActivity}
          activeOpacity={0.85}
          disabled={removing}
          style={{ marginTop: 20 }}
          testID="cd-remove"
        >
          <LinearGradient
            colors={['rgba(239,68,68,0.15)', 'rgba(127,29,29,0.08)']}
            style={s.removeCard}
          >
            {removing ? (
              <ActivityIndicator color="#EF4444" />
            ) : (
              <>
                <Ionicons name="trash-outline" size={24} color="#EF4444" />
                <Text style={s.removeText}>Remover atividade</Text>
              </>
            )}
          </LinearGradient>
        </TouchableOpacity>

        <View style={{ height: 30 }} />
      </ScrollView>
    </SafeScreen>
  );
}

const s = StyleSheet.create({
  scrollContent: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 20 },

  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
    paddingBottom: 18,
  },
  headerTitle: { color: '#FFF', fontSize: 20, fontWeight: '900', letterSpacing: -0.4 },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  heroWrap: { alignItems: 'center', marginVertical: 20 },
  heroIconCircle: {
    width: 130,
    height: 130,
    borderRadius: 65,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  heroTitle: { color: '#FFF', fontSize: 38, fontWeight: '900', letterSpacing: -1, marginTop: 22 },
  heroSub: { color: '#A1A1AA', fontSize: 15, marginTop: 6, fontWeight: '500' },
  heroSubAccent: { fontWeight: '800' },

  statsCard: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    padding: 20,
    marginTop: 20,
  },
  statsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statCol: { flex: 1, alignItems: 'center' },
  statLabel: { color: '#A1A1AA', fontSize: 12, marginTop: 8, fontWeight: '600' },
  statVal: { color: '#FFF', fontSize: 18, fontWeight: '900', marginTop: 4, letterSpacing: -0.3 },
  statDivider: { width: 1, height: 64, backgroundColor: 'rgba(255,255,255,0.10)', marginHorizontal: 6 },

  sectionTitle: {
    color: '#FFF',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.5,
    marginTop: 28,
    marginBottom: 12,
  },
  descText: { color: '#A1A1AA', fontSize: 15, lineHeight: 24, fontWeight: '500' },

  actionsRow: { flexDirection: 'row', gap: 12 },
  actionCard: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    paddingVertical: 24,
    alignItems: 'center',
    gap: 10,
  },
  actionText: { color: '#FFF', fontSize: 14, fontWeight: '700', textAlign: 'center', paddingHorizontal: 6 },

  nextCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    padding: 14,
  },
  nextDateBadge: {
    width: 60,
    height: 76,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  nextDateShort: { color: '#A1A1AA', fontSize: 12, fontWeight: '800', letterSpacing: 0.5 },
  nextDateNum: { color: '#FFF', fontSize: 26, fontWeight: '900', marginTop: 2 },
  nextTitle: { fontSize: 19, fontWeight: '900', letterSpacing: -0.3 },
  nextSub: { color: '#A1A1AA', fontSize: 13, marginTop: 4 },

  removeCard: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.30)',
    paddingVertical: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  removeText: { color: '#EF4444', fontSize: 17, fontWeight: '900' },
});
