/**
 * VythaLab — Calendário de Treinos (premium biohacker visual).
 * Mantém integração com /api/schedule + /api/workouts e suporte a
 * repeat_weekly. Visual inspirado em Whoop / Oura / Tesla com gradientes
 * cyan + emerald.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  Alert,
  Switch,
  StatusBar,
} from 'react-native';
import { useRouter } from 'expo-router';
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

interface Workout {
  workout_id: string;
  name: string;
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
    description: string;
  }
> = {
  workout: { icon: 'barbell', label: 'Treino', color: '#3B82F6', description: 'Musculação programada' },
  running: { icon: 'walk', label: 'Corrida', color: '#00F5B0', description: '30 min • Cardio leve' },
  rest: { icon: 'moon', label: 'Descanso', color: '#C084FC', description: 'Recuperação ativa' },
};

// ── Helper: get current week's monday-sunday day numbers (1..31)
function getWeekDates(): Record<DayKey, number> {
  const now = new Date();
  const dow = now.getDay(); // 0 = sun, 1 = mon, ...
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
  const [selectedDay, setSelectedDay] = useState<DayKey>('mon');

  const weekDates = useMemo(getWeekDates, []);

  useEffect(() => {
    load();
    // Auto-select today's weekday if within Mon-Sun
    const dow = new Date().getDay();
    const map: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    setSelectedDay(map[dow]);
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
        setSchedule(
          data.schedule || { mon: null, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null },
        );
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

  const saveSchedule = async (
    newSched: Record<DayKey, ScheduleItem | null>,
    repeat: boolean = repeatWeekly,
  ) => {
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
    } catch {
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
    const next = {
      ...schedule,
      [day]: { type: 'workout' as ItemType, workout_id: w.workout_id, workout_name: w.name },
    };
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

  const toggleRepeat = (val: boolean) => {
    setRepeatWeekly(val);
    saveSchedule(schedule, val);
  };

  const openDayDetails = (day: DayKey) => {
    const item = schedule[day];
    if (!item) {
      // No activity yet → open picker
      setPickerDay(day);
      return;
    }
    // Has activity → open details
    router.push({
      pathname: '/calendar-details',
      params: {
        day,
        full: DAYS.find((d) => d.key === day)?.full || '',
        date: String(weekDates[day]),
        type: item.type,
        workout_name: item.workout_name || '',
      },
    });
  };

  if (loading) {
    return (
      <SafeScreen includeBottom>
        <View style={s.headerBar}>
          <TouchableOpacity onPress={() => router.back()} style={s.iconBtn} testID="cal-back-btn">
            <Ionicons name="chevron-back" size={22} color="#FFF" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Calendário</Text>
          <View style={s.iconBtn} />
        </View>
        <View style={s.center}>
          <ActivityIndicator color="#00F5B0" />
        </View>
      </SafeScreen>
    );
  }

  return (
    <SafeScreen includeBottom>
      <StatusBar barStyle="light-content" />
      <LinearGradient
        colors={['#020617', '#000000', '#020617']}
        style={StyleSheet.absoluteFill}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scrollContent}
      >
        {/* HEADER */}
        <View style={s.headerBar}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={s.iconBtn}
            testID="cal-back-btn"
          >
            <Ionicons name="chevron-back" size={22} color="#FFF" />
          </TouchableOpacity>

          <Text style={s.headerTitle}>Calendário</Text>

          {saving ? (
            <View style={s.iconBtn}>
              <ActivityIndicator color="#00F5B0" size="small" />
            </View>
          ) : (
            <TouchableOpacity style={s.iconBtn} onPress={() => router.push('/notifications')} testID="cal-bell-btn">
              <Ionicons name="notifications-outline" size={22} color="#FFF" />
            </TouchableOpacity>
          )}
        </View>

        {/* DESCRIPTION */}
        <Text style={s.intro}>
          Monte sua rotina semanal. Toque em um dia para atribuir treino, corrida ou descanso.
        </Text>

        {/* REPEAT CARD */}
        <LinearGradient
          colors={['rgba(255,255,255,0.08)', 'rgba(255,255,255,0.03)']}
          style={s.repeatCard}
        >
          <View style={s.repeatRow}>
            <View style={s.repeatLeft}>
              <View style={s.repeatIconWrap}>
                <Ionicons name="calendar" size={22} color="#00F5B0" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.repeatTitle}>Repetir toda semana</Text>
                <Text style={s.repeatSub}>
                  {repeatWeekly
                    ? 'Sua agenda se repete automaticamente.'
                    : 'Agenda válida só para esta semana.'}
                </Text>
              </View>
            </View>

            <Switch
              value={repeatWeekly}
              onValueChange={toggleRepeat}
              thumbColor="#FFFFFF"
              trackColor={{ false: '#3F3F46', true: '#00F5B0' }}
              testID="repeat-weekly-toggle"
            />
          </View>
        </LinearGradient>

        {/* DAYS TABS (horizontal scroll) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.tabsRow}
        >
          {DAYS.map((d) => {
            const active = selectedDay === d.key;
            return (
              <TouchableOpacity
                key={d.key}
                onPress={() => setSelectedDay(d.key)}
                style={s.tabWrap}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={
                    active
                      ? ['#00F5B0', '#0EA5E9']
                      : ['rgba(255,255,255,0.06)', 'rgba(255,255,255,0.03)']
                  }
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={s.tabPill}
                >
                  <Text style={[s.tabText, active && s.tabTextActive]}>{d.short}</Text>
                </LinearGradient>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* DAY LIST */}
        {DAYS.map((d) => {
          const item = schedule[d.key];
          const meta = item ? TYPE_META[item.type] : null;
          const active = selectedDay === d.key;
          const date = weekDates[d.key];

          const title = item
            ? item.type === 'workout'
              ? item.workout_name || 'Treino'
              : meta?.label || ''
            : 'Sem atividade';
          const color = meta?.color || '#71717A';

          return (
            <TouchableOpacity
              key={d.key}
              onPress={() => openDayDetails(d.key)}
              activeOpacity={0.9}
              style={{ marginBottom: 14 }}
              testID={`cal-day-${d.key}`}
            >
              <LinearGradient
                colors={
                  active
                    ? ['rgba(0,245,176,0.22)', 'rgba(14,165,233,0.10)', 'rgba(0,0,0,0.95)']
                    : ['rgba(255,255,255,0.06)', 'rgba(255,255,255,0.02)']
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[s.dayCard, active && s.dayCardActive]}
              >
                {/* Date badge */}
                <View
                  style={[
                    s.dateBadge,
                    {
                      backgroundColor: `${color}1F`,
                      borderColor: `${color}40`,
                    },
                  ]}
                >
                  <Text style={s.dateShort}>{d.short}</Text>
                  <Text style={s.dateNum}>{date}</Text>
                </View>

                {/* Body */}
                <View style={{ flex: 1, marginLeft: 14 }}>
                  <Text style={s.dayTitle}>{d.full}</Text>

                  {item ? (
                    <>
                      <View style={s.itemTypeRow}>
                        <Ionicons name={meta!.icon} size={16} color={color} />
                        <Text style={[s.itemTypeText, { color }]}>{title}</Text>
                      </View>
                      <Text style={s.itemSub}>
                        {item.type === 'workout'
                          ? 'Musculação programada'
                          : meta?.description}
                      </Text>
                    </>
                  ) : (
                    <Text style={s.emptyDay}>Toque para agendar</Text>
                  )}
                </View>

                <Ionicons name="chevron-forward" size={22} color="#A1A1AA" />
              </LinearGradient>
            </TouchableOpacity>
          );
        })}

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* BOTTOM "ADICIONAR ATIVIDADE" BUTTON */}
      <View style={s.bottomBtnWrap} pointerEvents="box-none">
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => setPickerDay(selectedDay)}
          testID="add-activity-btn"
        >
          <LinearGradient
            colors={['#00F5B0', '#0EA5E9']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={s.bottomBtn}
          >
            <Ionicons name="add" size={26} color="#000" />
            <Text style={s.bottomBtnText}>Adicionar atividade</Text>
          </LinearGradient>
        </TouchableOpacity>
      </View>

      {/* TYPE PICKER BOTTOM SHEET */}
      <Modal
        visible={pickerDay !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setPickerDay(null)}
      >
        <View style={s.overlay}>
          <View style={s.sheet}>
            <View style={s.sheetHandle} />
            <Text style={s.sheetTitle}>
              {pickerDay ? DAYS.find((d) => d.key === pickerDay)?.full : ''}
            </Text>
            <Text style={s.sheetSub}>O que você vai fazer nesse dia?</Text>

            <TouchableOpacity
              style={s.typeBtn}
              testID="pick-workout"
              onPress={() => pickerDay && assignType(pickerDay, 'workout')}
            >
              <View style={[s.typeIcon, { backgroundColor: '#3B82F622', borderColor: '#3B82F640' }]}>
                <Ionicons name="barbell" size={20} color="#3B82F6" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.typeTitle}>Treino</Text>
                <Text style={s.typeSubText}>Escolher um treino salvo</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#52525B" />
            </TouchableOpacity>

            <TouchableOpacity
              style={s.typeBtn}
              testID="pick-running"
              onPress={() => pickerDay && assignType(pickerDay, 'running')}
            >
              <View style={[s.typeIcon, { backgroundColor: '#00F5B022', borderColor: '#00F5B040' }]}>
                <Ionicons name="walk" size={20} color="#00F5B0" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.typeTitle}>Corrida</Text>
                <Text style={s.typeSubText}>Dia de cardio / GPS</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={s.typeBtn}
              testID="pick-rest"
              onPress={() => pickerDay && assignType(pickerDay, 'rest')}
            >
              <View style={[s.typeIcon, { backgroundColor: '#C084FC22', borderColor: '#C084FC40' }]}>
                <Ionicons name="moon" size={20} color="#C084FC" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.typeTitle}>Dia de Descanso</Text>
                <Text style={s.typeSubText}>Recuperação é treino também 😴</Text>
              </View>
            </TouchableOpacity>

            {pickerDay && schedule[pickerDay] && (
              <TouchableOpacity
                style={s.removeBtn}
                testID="pick-remove"
                onPress={() => pickerDay && clearDay(pickerDay)}
              >
                <Ionicons name="trash-outline" size={18} color="#EF4444" />
                <Text style={s.removeBtnText}>Remover do calendário</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity style={s.cancelBtn} onPress={() => setPickerDay(null)}>
              <Text style={s.cancelBtnText}>Cancelar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* WORKOUT PICKER */}
      <Modal
        visible={workoutPickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setWorkoutPickerOpen(false)}
      >
        <View style={s.overlay}>
          <View style={s.sheet}>
            <View style={s.sheetHandle} />
            <Text style={s.sheetTitle}>Escolher Treino</Text>
            <Text style={s.sheetSub}>
              {pickerDay ? DAYS.find((d) => d.key === pickerDay)?.full : ''}
            </Text>
            {workouts.length === 0 ? (
              <View style={{ paddingVertical: 30, alignItems: 'center' }}>
                <Ionicons name="barbell-outline" size={28} color="#71717A" />
                <Text style={s.emptyWk}>Nenhum treino salvo</Text>
                <Text style={s.emptyWkSub}>Crie um treino na aba Treinos primeiro</Text>
              </View>
            ) : (
              <ScrollView style={{ maxHeight: 360 }}>
                {workouts.map((w) => (
                  <TouchableOpacity
                    key={w.workout_id}
                    testID={`pick-workout-${w.workout_id}`}
                    style={s.workoutPill}
                    onPress={() => pickerDay && assignWorkout(pickerDay, w)}
                  >
                    <Ionicons name="barbell" size={16} color="#3B82F6" />
                    <Text style={s.workoutPillText}>{w.name}</Text>
                    <Ionicons name="chevron-forward" size={16} color="#52525B" />
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
            <TouchableOpacity style={s.cancelBtn} onPress={() => setWorkoutPickerOpen(false)}>
              <Text style={s.cancelBtnText}>Voltar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeScreen>
  );
}

const s = StyleSheet.create({
  scrollContent: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 20 },

  // HEADER
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
    paddingBottom: 18,
  },
  headerTitle: { color: '#FFF', fontSize: 28, fontWeight: '900', letterSpacing: -0.5 },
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
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  intro: { color: '#A1A1AA', fontSize: 14, lineHeight: 21, marginBottom: 18 },

  // REPEAT CARD
  repeatCard: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    padding: 16,
    marginBottom: 22,
  },
  repeatRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  repeatLeft: { flexDirection: 'row', alignItems: 'center', flex: 1, gap: 14 },
  repeatIconWrap: {
    width: 50,
    height: 50,
    borderRadius: 16,
    backgroundColor: 'rgba(0,245,176,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0,245,176,0.20)',
  },
  repeatTitle: { color: '#FFF', fontSize: 17, fontWeight: '800' },
  repeatSub: { color: '#A1A1AA', fontSize: 13, marginTop: 2, lineHeight: 18 },

  // TABS
  tabsRow: { paddingRight: 20, gap: 8, marginBottom: 18 },
  tabWrap: { marginRight: 0 },
  tabPill: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  tabText: { color: '#D4D4D8', fontWeight: '800', fontSize: 13, letterSpacing: 0.5 },
  tabTextActive: { color: '#000' },

  // DAY CARD
  dayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    padding: 14,
  },
  dayCardActive: {
    borderColor: 'rgba(0,245,176,0.30)',
  },
  dateBadge: {
    width: 64,
    height: 80,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  dateShort: { color: '#D4D4D8', fontSize: 13, fontWeight: '800', letterSpacing: 0.5 },
  dateNum: { color: '#FFF', fontSize: 28, fontWeight: '900', marginTop: 2 },

  dayTitle: { color: '#FFF', fontSize: 19, fontWeight: '800', letterSpacing: -0.3 },
  itemTypeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  itemTypeText: { fontSize: 15, fontWeight: '700' },
  itemSub: { color: '#A1A1AA', fontSize: 13, marginTop: 4, lineHeight: 18 },
  emptyDay: { color: '#52525B', fontSize: 13, marginTop: 6, fontStyle: 'italic' },

  // BOTTOM BUTTON
  bottomBtnWrap: {
    position: 'absolute',
    bottom: 22,
    left: 20,
    right: 20,
  },
  bottomBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    borderRadius: 22,
    gap: 10,
    shadowColor: '#00F5B0',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 18,
    elevation: 12,
  },
  bottomBtnText: { color: '#000', fontSize: 18, fontWeight: '900', letterSpacing: -0.3 },

  // BOTTOM SHEET
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#0A0A0A',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 12,
    paddingHorizontal: 18,
    paddingBottom: 32,
    borderWidth: 1,
    borderColor: '#1F1F22',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#27272A',
    marginBottom: 14,
  },
  sheetTitle: { color: '#FFF', fontSize: 19, fontWeight: '900', textAlign: 'center' },
  sheetSub: { color: '#71717A', fontSize: 12, textAlign: 'center', marginBottom: 18, fontWeight: '600' },

  typeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#121214',
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#1F1F22',
  },
  typeIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  typeTitle: { color: '#FFF', fontSize: 15, fontWeight: '800' },
  typeSubText: { color: '#71717A', fontSize: 12, marginTop: 2 },

  removeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    marginTop: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EF444450',
    backgroundColor: 'rgba(239,68,68,0.12)',
  },
  removeBtnText: { color: '#EF4444', fontSize: 14, fontWeight: '800' },
  cancelBtn: { paddingVertical: 14, alignItems: 'center', marginTop: 6 },
  cancelBtnText: { color: '#71717A', fontSize: 14, fontWeight: '700' },

  // WORKOUT PICKER
  workoutPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#121214',
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#1F1F22',
  },
  workoutPillText: { color: '#FFF', fontSize: 14, fontWeight: '700', flex: 1 },
  emptyWk: { color: '#A1A1AA', fontSize: 14, fontWeight: '700', marginTop: 12 },
  emptyWkSub: { color: '#71717A', fontSize: 12, marginTop: 4 },
});
