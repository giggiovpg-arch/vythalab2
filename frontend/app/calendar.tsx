import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal, ActivityIndicator, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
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

interface Workout {
  workout_id: string;
  name: string;
}

const DAYS: { key: DayKey; label: string; full: string }[] = [
  { key: 'mon', label: 'SEG', full: 'Segunda-feira' },
  { key: 'tue', label: 'TER', full: 'Terça-feira' },
  { key: 'wed', label: 'QUA', full: 'Quarta-feira' },
  { key: 'thu', label: 'QUI', full: 'Quinta-feira' },
  { key: 'fri', label: 'SEX', full: 'Sexta-feira' },
  { key: 'sat', label: 'SÁB', full: 'Sábado' },
  { key: 'sun', label: 'DOM', full: 'Domingo' },
];

const TYPE_META: Record<ItemType, { icon: any; label: string; color: string; bg: string }> = {
  workout: { icon: 'barbell', label: 'Treino', color: '#FFFFFF', bg: '#18181B' },
  running: { icon: 'walk', label: 'Corrida', color: '#22C55E', bg: '#0B2014' },
  rest: { icon: 'bed-outline', label: 'Descanso', color: '#A1A1AA', bg: '#1A1A1D' },
};

export default function CalendarScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [schedule, setSchedule] = useState<Record<DayKey, ScheduleItem | null>>({
    mon: null, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null,
  });
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [pickerDay, setPickerDay] = useState<DayKey | null>(null);
  const [workoutPickerOpen, setWorkoutPickerOpen] = useState(false);
  const [repeatWeekly, setRepeatWeekly] = useState(true);

  useEffect(() => {
    load();
  }, []);

  const load = async () => {
    try {
      setLoading(true);
      const token = await AsyncStorage.getItem('session_token');
      const [schedRes, workoutsRes] = await Promise.all([
        fetch(`${BACKEND_URL}/api/schedule`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${BACKEND_URL}/api/workouts`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (schedRes.ok) {
        const data = await schedRes.json();
        setSchedule(data.schedule || { mon: null, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null });
        setRepeatWeekly(data.repeat_weekly !== false);
      }
      if (workoutsRes.ok) {
        setWorkouts(await workoutsRes.json());
      }
    } catch (e) {
      console.log('cal err', e);
    } finally {
      setLoading(false);
    }
  };

  const saveSchedule = async (newSched: Record<DayKey, ScheduleItem | null>, repeat: boolean = repeatWeekly) => {
    setSaving(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/schedule`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ schedule: newSched, repeat_weekly: repeat }),
      });
      if (!res.ok) {
        const t = await res.text();
        Alert.alert('Erro', `Falha ao salvar: ${t}`);
      }
    } catch (e) {
      Alert.alert('Erro', 'Falha ao salvar agenda');
    } finally {
      setSaving(false);
    }
  };

  const assignType = (day: DayKey, type: ItemType) => {
    if (type === 'workout') {
      setPickerDay(day);
      setWorkoutPickerOpen(true);
      return;
    }
    const next = { ...schedule, [day]: { type } };
    setSchedule(next);
    saveSchedule(next);
    setPickerDay(null);
  };

  const assignWorkout = (day: DayKey, w: Workout) => {
    const next = { ...schedule, [day]: { type: 'workout' as ItemType, workout_id: w.workout_id, workout_name: w.name } };
    setSchedule(next);
    saveSchedule(next);
    setWorkoutPickerOpen(false);
    setPickerDay(null);
  };

  const clearDay = (day: DayKey) => {
    const next = { ...schedule, [day]: null };
    setSchedule(next);
    saveSchedule(next);
    setPickerDay(null);
  };

  const toggleRepeat = () => {
    const next = !repeatWeekly;
    setRepeatWeekly(next);
    saveSchedule(schedule, next);
  };

  if (loading) {
    return (
      <SafeScreen includeBottom>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} testID="cal-back-btn"><Ionicons name="chevron-back" size={24} color="#FFF" /></TouchableOpacity>
          <Text style={styles.title}>Calendário</Text>
          <View style={{ width: 24 }} />
        </View>
        <View style={styles.center}><ActivityIndicator color="#FFF" /></View>
      </SafeScreen>
    );
  }

  return (
    <SafeScreen includeBottom>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} testID="cal-back-btn"><Ionicons name="chevron-back" size={24} color="#FFF" /></TouchableOpacity>
        <Text style={styles.title}>Calendário</Text>
        {saving ? <ActivityIndicator color="#22C55E" /> : <View style={{ width: 24 }} />}
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.intro}>
          Monte sua rotina semanal. Toque em um dia para atribuir Treino, Corrida ou Descanso.
        </Text>

        {/* Repeat weekly toggle */}
        <TouchableOpacity onPress={toggleRepeat} style={styles.repeatRow} activeOpacity={0.8} testID="repeat-weekly-toggle">
          <View style={styles.repeatLeft}>
            <Ionicons name="repeat" size={16} color="#A1A1AA" />
            <View>
              <Text style={styles.repeatTitle}>Repetir toda semana</Text>
              <Text style={styles.repeatSub}>{repeatWeekly ? 'Sua agenda se repete automaticamente.' : 'Agenda válida só para esta semana.'}</Text>
            </View>
          </View>
          <View style={[styles.switch, repeatWeekly && styles.switchOn]}>
            <View style={[styles.switchDot, repeatWeekly && styles.switchDotOn]} />
          </View>
        </TouchableOpacity>

        {/* Days */}
        {DAYS.map(({ key, full, label }) => {
          const item = schedule[key];
          const meta = item ? TYPE_META[item.type] : null;
          return (
            <TouchableOpacity
              key={key}
              testID={`cal-day-${key}`}
              style={[styles.dayCard, meta && { backgroundColor: meta.bg, borderColor: meta.color + '40' }]}
              onPress={() => setPickerDay(key)}
              activeOpacity={0.85}
            >
              <View style={styles.dayBadge}>
                <Text style={styles.dayBadgeText}>{label}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.dayName}>{full}</Text>
                {item ? (
                  <View style={styles.itemRow}>
                    <Ionicons name={TYPE_META[item.type].icon} size={13} color={TYPE_META[item.type].color} />
                    <Text style={[styles.itemText, { color: TYPE_META[item.type].color }]}>
                      {item.type === 'workout' ? (item.workout_name || 'Treino') : TYPE_META[item.type].label}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.emptyDay}>Toque para agendar</Text>
                )}
              </View>
              <Ionicons name="chevron-forward" size={18} color="#52525B" />
            </TouchableOpacity>
          );
        })}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Type picker bottom sheet */}
      <Modal visible={pickerDay !== null} transparent animationType="slide" onRequestClose={() => setPickerDay(null)}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>
              {pickerDay ? DAYS.find((d) => d.key === pickerDay)?.full : ''}
            </Text>
            <Text style={styles.sheetSub}>O que você vai fazer nesse dia?</Text>

            <TouchableOpacity
              style={styles.typeBtn}
              testID="pick-workout"
              onPress={() => pickerDay && assignType(pickerDay, 'workout')}
            >
              <View style={[styles.typeIcon, { backgroundColor: '#FFFFFF' }]}><Ionicons name="barbell" size={18} color="#000" /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.typeTitle}>Treino</Text>
                <Text style={styles.typeSub}>Escolher um treino salvo</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#52525B" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.typeBtn}
              testID="pick-running"
              onPress={() => pickerDay && assignType(pickerDay, 'running')}
            >
              <View style={[styles.typeIcon, { backgroundColor: '#22C55E' }]}><Ionicons name="walk" size={18} color="#000" /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.typeTitle}>Corrida</Text>
                <Text style={styles.typeSub}>Dia de cardio / GPS</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.typeBtn}
              testID="pick-rest"
              onPress={() => pickerDay && assignType(pickerDay, 'rest')}
            >
              <View style={[styles.typeIcon, { backgroundColor: '#27272A' }]}><Ionicons name="bed-outline" size={18} color="#A1A1AA" /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.typeTitle}>Dia de Descanso</Text>
                <Text style={styles.typeSub}>Recuperação é treino também 😴</Text>
              </View>
            </TouchableOpacity>

            {pickerDay && schedule[pickerDay] && (
              <TouchableOpacity
                style={styles.removeBtn}
                testID="pick-remove"
                onPress={() => pickerDay && clearDay(pickerDay)}
              >
                <Ionicons name="trash-outline" size={16} color="#EF4444" />
                <Text style={styles.removeBtnText}>Remover do calendário</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity style={styles.cancelBtn} onPress={() => setPickerDay(null)}>
              <Text style={styles.cancelBtnText}>Cancelar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Workout picker */}
      <Modal visible={workoutPickerOpen} transparent animationType="slide" onRequestClose={() => setWorkoutPickerOpen(false)}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Escolher Treino</Text>
            <Text style={styles.sheetSub}>
              {pickerDay ? DAYS.find((d) => d.key === pickerDay)?.full : ''}
            </Text>
            {workouts.length === 0 ? (
              <View style={{ paddingVertical: 30, alignItems: 'center' }}>
                <Ionicons name="barbell-outline" size={28} color="#71717A" />
                <Text style={styles.emptyWk}>Nenhum treino salvo</Text>
                <Text style={styles.emptyWkSub}>Crie um treino na aba Treinos primeiro</Text>
              </View>
            ) : (
              <ScrollView style={{ maxHeight: 360 }}>
                {workouts.map((w) => (
                  <TouchableOpacity
                    key={w.workout_id}
                    testID={`pick-workout-${w.workout_id}`}
                    style={styles.workoutPill}
                    onPress={() => pickerDay && assignWorkout(pickerDay, w)}
                  >
                    <Ionicons name="barbell" size={16} color="#FFF" />
                    <Text style={styles.workoutPillText}>{w.name}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setWorkoutPickerOpen(false)}>
              <Text style={styles.cancelBtnText}>Voltar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#27272A' },
  title: { fontSize: 16, fontWeight: '700', color: '#FFF' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { padding: 16, paddingBottom: 40 },
  intro: { color: '#A1A1AA', fontSize: 12, marginBottom: 14, lineHeight: 18 },

  repeatRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#0A0A0A', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#27272A', marginBottom: 16 },
  repeatLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  repeatTitle: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  repeatSub: { color: '#71717A', fontSize: 11, marginTop: 2 },
  switch: { width: 40, height: 22, borderRadius: 11, backgroundColor: '#27272A', padding: 2, justifyContent: 'center' },
  switchOn: { backgroundColor: '#22C55E' },
  switchDot: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#FFF' },
  switchDotOn: { transform: [{ translateX: 18 }] },

  dayCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0A0A0A', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#27272A', marginBottom: 10, gap: 12 },
  dayBadge: { width: 42, height: 42, borderRadius: 10, backgroundColor: '#18181B', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#27272A' },
  dayBadgeText: { color: '#A1A1AA', fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  dayName: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  itemText: { fontSize: 12, fontWeight: '700' },
  emptyDay: { color: '#52525B', fontSize: 11, marginTop: 3, fontStyle: 'italic' },

  // Bottom sheet
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#0A0A0A', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 12, paddingHorizontal: 16, paddingBottom: 28, borderWidth: 1, borderColor: '#1F1F22' },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#27272A', marginBottom: 12 },
  sheetTitle: { color: '#FFF', fontSize: 18, fontWeight: '900', textAlign: 'center' },
  sheetSub: { color: '#71717A', fontSize: 11, textAlign: 'center', marginBottom: 16, fontWeight: '600' },
  typeBtn: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#121214', borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: '#1F1F22' },
  typeIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  typeTitle: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  typeSub: { color: '#71717A', fontSize: 11, marginTop: 2 },
  removeBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, marginTop: 4, borderRadius: 10, borderWidth: 1, borderColor: '#EF444450', backgroundColor: '#1F0A0A' },
  removeBtnText: { color: '#EF4444', fontSize: 13, fontWeight: '700' },
  cancelBtn: { paddingVertical: 12, alignItems: 'center', marginTop: 6 },
  cancelBtnText: { color: '#71717A', fontSize: 13, fontWeight: '700' },

  // Workout picker
  workoutPill: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#121214', borderRadius: 10, padding: 12, marginBottom: 6, borderWidth: 1, borderColor: '#1F1F22' },
  workoutPillText: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  emptyWk: { color: '#A1A1AA', fontSize: 13, fontWeight: '700', marginTop: 10 },
  emptyWkSub: { color: '#71717A', fontSize: 11, marginTop: 4 },
});
