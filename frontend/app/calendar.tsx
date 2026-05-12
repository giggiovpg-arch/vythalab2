/**
 * VythaLab — Calendário (lista por dia).
 *
 * - Cada dia aceita múltiplos Treinos e Corridas; "Descanso" é exclusivo.
 * - Sininho 🔔 por dia abre /notifications (lembretes do dia).
 * - Cores: vazio=cinza, descanso=AZUL, exatamente 1 atividade=VERDE, 2+=VERMELHO.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal,
  ActivityIndicator, Alert, Switch, StatusBar,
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

interface Workout { workout_id: string; name: string; }

const DAYS: { key: DayKey; short: string; full: string }[] = [
  { key: 'mon', short: 'SEG', full: 'Segunda-feira' },
  { key: 'tue', short: 'TER', full: 'Terça-feira' },
  { key: 'wed', short: 'QUA', full: 'Quarta-feira' },
  { key: 'thu', short: 'QUI', full: 'Quinta-feira' },
  { key: 'fri', short: 'SEX', full: 'Sexta-feira' },
  { key: 'sat', short: 'SÁB', full: 'Sábado' },
  { key: 'sun', short: 'DOM', full: 'Domingo' },
];

const TYPE_META: Record<ItemType, { icon: keyof typeof Ionicons.glyphMap; label: string; color: string; description: string; }> = {
  workout: { icon: 'barbell', label: 'Treino', color: '#3B82F6', description: 'Musculação programada' },
  running: { icon: 'walk', label: 'Corrida', color: '#00F5B0', description: 'Cardio / GPS' },
  rest:    { icon: 'moon', label: 'Descanso', color: '#60A5FA', description: 'Recuperação ativa' },
};

// Color rule (per spec): empty=gray, rest=BLUE, 1 activity=GREEN, 2+=RED
function dayStatusColor(items: ScheduleItem[]): string {
  if (!items || items.length === 0) return '#71717A';
  if (items.some((i) => i.type === 'rest')) return '#3B82F6'; // BLUE
  const activityCount = items.filter((i) => i.type === 'workout' || i.type === 'running').length;
  if (activityCount === 1) return '#00F5B0'; // GREEN
  return '#EF4444'; // RED — 2 or more
}

function dayStatusLabel(items: ScheduleItem[]): string {
  if (!items || items.length === 0) return 'Sem atividade';
  if (items.some((i) => i.type === 'rest')) return 'Descanso';
  const count = items.filter((i) => i.type === 'workout' || i.type === 'running').length;
  return `${count} ${count === 1 ? 'atividade' : 'atividades'}`;
}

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

type ScheduleMap = Record<DayKey, ScheduleItem[]>;

const EMPTY_SCHED: ScheduleMap = {
  mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [],
};

export default function CalendarScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [schedule, setSchedule] = useState<ScheduleMap>(EMPTY_SCHED);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [pickerDay, setPickerDay] = useState<DayKey | null>(null);
  const [workoutPickerOpen, setWorkoutPickerOpen] = useState(false);
  const [repeatWeekly, setRepeatWeekly] = useState(true);
  const [selectedDay, setSelectedDay] = useState<DayKey>('mon');

  const weekDates = useMemo(getWeekDates, []);

  useEffect(() => {
    load();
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
        const next: ScheduleMap = { ...EMPTY_SCHED };
        for (const k of Object.keys(EMPTY_SCHED) as DayKey[]) {
          const raw = data?.schedule?.[k];
          if (Array.isArray(raw)) next[k] = raw;
          else if (raw && typeof raw === 'object') next[k] = [raw]; // legacy
          else next[k] = [];
        }
        setSchedule(next);
        setRepeatWeekly(data.repeat_weekly !== false);
      }
      if (workoutsRes.ok) setWorkouts(await workoutsRes.json());
    } catch (e) { console.log('cal err', e); }
    finally { setLoading(false); }
  };

  const saveSchedule = async (next: ScheduleMap, repeat: boolean = repeatWeekly) => {
    setSaving(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/schedule`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ schedule: next, repeat_weekly: repeat }),
      });
      if (!res.ok) {
        const t = await res.text();
        Alert.alert('Erro', `Falha ao salvar: ${t}`);
      }
    } catch { Alert.alert('Erro', 'Falha ao salvar agenda'); }
    finally { setSaving(false); }
  };

  // ── Add ──
  const hasActivity = (day: DayKey) =>
    schedule[day].some((i) => i.type === 'workout' || i.type === 'running');
  const hasRest = (day: DayKey) => schedule[day].some((i) => i.type === 'rest');

  const addRunning = (day: DayKey) => {
    if (hasRest(day)) {
      Alert.alert('Bloqueado', 'Este dia está marcado como Descanso. Remova o Descanso antes de adicionar atividades.');
      return;
    }
    const next = { ...schedule, [day]: [...schedule[day], { type: 'running' as ItemType }] };
    setSchedule(next); saveSchedule(next);
    setPickerDay(null);
  };

  const openWorkoutPicker = (day: DayKey) => {
    if (hasRest(day)) {
      Alert.alert('Bloqueado', 'Este dia está marcado como Descanso. Remova o Descanso antes de adicionar atividades.');
      return;
    }
    setPickerDay(day);
    setWorkoutPickerOpen(true);
  };

  const addWorkout = (day: DayKey, w: Workout) => {
    if (hasRest(day)) return;
    const next = {
      ...schedule,
      [day]: [...schedule[day], { type: 'workout' as ItemType, workout_id: w.workout_id, workout_name: w.name }],
    };
    setSchedule(next); saveSchedule(next);
    setWorkoutPickerOpen(false);
    setPickerDay(null);
  };

  const setAsRest = (day: DayKey) => {
    if (hasActivity(day)) {
      Alert.alert(
        'Bloqueado',
        'Este dia tem Treinos ou Corridas. Remova-os antes de marcar como Descanso.',
      );
      return;
    }
    const next = { ...schedule, [day]: [{ type: 'rest' as ItemType }] };
    setSchedule(next); saveSchedule(next);
    setPickerDay(null);
  };

  const removeItemAt = (day: DayKey, idx: number) => {
    const arr = [...schedule[day]];
    arr.splice(idx, 1);
    const next = { ...schedule, [day]: arr };
    setSchedule(next); saveSchedule(next);
  };

  const clearDay = (day: DayKey) => {
    const next = { ...schedule, [day]: [] };
    setSchedule(next); saveSchedule(next);
    setPickerDay(null);
  };

  const toggleRepeat = (val: boolean) => {
    setRepeatWeekly(val);
    saveSchedule(schedule, val);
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
        <View style={s.center}><ActivityIndicator color="#00F5B0" /></View>
      </SafeScreen>
    );
  }

  return (
    <SafeScreen includeBottom>
      <StatusBar barStyle="light-content" />
      <LinearGradient colors={['#020617', '#000000', '#020617']} style={StyleSheet.absoluteFill} />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scrollContent}>
        {/* HEADER */}
        <View style={s.headerBar}>
          <TouchableOpacity onPress={() => router.back()} style={s.iconBtn} testID="cal-back-btn">
            <Ionicons name="chevron-back" size={22} color="#FFF" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Calendário</Text>
          {saving ? (
            <View style={s.iconBtn}><ActivityIndicator color="#00F5B0" size="small" /></View>
          ) : (
            <TouchableOpacity style={s.iconBtn} onPress={() => router.push('/notifications')} testID="cal-bell-btn">
              <Ionicons name="notifications-outline" size={22} color="#FFF" />
            </TouchableOpacity>
          )}
        </View>

        <Text style={s.intro}>
          Adicione múltiplos Treinos ou Corridas no mesmo dia. Toque no sininho para abrir os Lembretes.
        </Text>

        {/* REPEAT CARD */}
        <LinearGradient colors={['rgba(255,255,255,0.08)', 'rgba(255,255,255,0.03)']} style={s.repeatCard}>
          <View style={s.repeatRow}>
            <View style={s.repeatLeft}>
              <View style={s.repeatIconWrap}>
                <Ionicons name="calendar" size={22} color="#00F5B0" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.repeatTitle}>Repetir toda semana</Text>
                <Text style={s.repeatSub}>
                  {repeatWeekly ? 'Sua agenda se repete automaticamente.' : 'Agenda válida só para esta semana.'}
                </Text>
              </View>
            </View>
            <Switch
              value={repeatWeekly} onValueChange={toggleRepeat}
              thumbColor="#FFFFFF" trackColor={{ false: '#3F3F46', true: '#00F5B0' }}
              testID="repeat-weekly-toggle"
            />
          </View>
        </LinearGradient>

        {/* LEGEND */}
        <View style={s.legendRow}>
          <LegendDot color="#71717A" label="Vazio" />
          <LegendDot color="#3B82F6" label="Descanso" />
          <LegendDot color="#00F5B0" label="1 atividade" />
          <LegendDot color="#EF4444" label="2+ atividades" />
        </View>

        {/* DAY TABS */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabsRow}>
          {DAYS.map((d) => {
            const active = selectedDay === d.key;
            const dotColor = dayStatusColor(schedule[d.key]);
            return (
              <TouchableOpacity
                key={d.key}
                onPress={() => setSelectedDay(d.key)}
                style={s.tabWrap}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={active
                    ? ['#00F5B0', '#0EA5E9']
                    : ['rgba(255,255,255,0.06)', 'rgba(255,255,255,0.03)']}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                  style={s.tabPill}
                >
                  <Text style={[s.tabText, active && s.tabTextActive]}>{d.short}</Text>
                  <View style={[s.tabStatusDot, { backgroundColor: dotColor }]} />
                </LinearGradient>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* DAY LIST */}
        {DAYS.map((d) => {
          const items = schedule[d.key];
          const date = weekDates[d.key];
          const statusColor = dayStatusColor(items);
          const dayIsRest = hasRest(d.key);
          const dayHasActivity = hasActivity(d.key);

          return (
            <View key={d.key} style={s.dayBlock} testID={`cal-day-${d.key}`}>
              {/* Day header strip */}
              <View style={[s.dayHead, { borderColor: `${statusColor}50` }]}>
                <View style={[s.dateBadge, { backgroundColor: `${statusColor}1F`, borderColor: `${statusColor}55` }]}>
                  <Text style={s.dateShort}>{d.short}</Text>
                  <Text style={[s.dateNum, { color: statusColor }]}>{date}</Text>
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={s.dayTitle}>{d.full}</Text>
                  <Text style={[s.dayStatus, { color: statusColor }]}>{dayStatusLabel(items)}</Text>
                </View>
                <TouchableOpacity
                  style={s.bellBtn}
                  onPress={() => router.push({ pathname: '/notifications', params: { day: d.key } })}
                  testID={`cal-bell-${d.key}`}
                >
                  <Ionicons name="notifications-outline" size={18} color="#FFF" />
                </TouchableOpacity>
              </View>

              {/* Items list */}
              {items.length > 0 && (
                <View style={s.itemsList}>
                  {items.map((it, idx) => {
                    const meta = TYPE_META[it.type];
                    const title = it.type === 'workout'
                      ? (it.workout_name || 'Treino')
                      : meta.label;
                    return (
                      <View key={`${it.type}-${idx}`} style={[s.itemRow, { borderColor: `${meta.color}33` }]}>
                        <View style={[s.itemIcon, { backgroundColor: `${meta.color}1F`, borderColor: `${meta.color}50` }]}>
                          <Ionicons name={meta.icon} size={16} color={meta.color} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[s.itemTypeText, { color: meta.color }]}>{title}</Text>
                          <Text style={s.itemSub}>{meta.description}</Text>
                        </View>
                        <TouchableOpacity onPress={() => removeItemAt(d.key, idx)} style={s.removeIconBtn} testID={`cal-rm-${d.key}-${idx}`}>
                          <Ionicons name="close" size={16} color="#A1A1AA" />
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>
              )}

              {/* Quick-add buttons */}
              <View style={s.actionsRow}>
                <TouchableOpacity
                  style={[s.addBtn, dayIsRest && s.disabled]}
                  onPress={() => openWorkoutPicker(d.key)}
                  disabled={dayIsRest}
                  testID={`cal-add-workout-${d.key}`}
                >
                  <Ionicons name="barbell" size={14} color={dayIsRest ? '#52525B' : '#3B82F6'} />
                  <Text style={[s.addBtnText, dayIsRest && { color: '#52525B' }]}>Treino</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.addBtn, dayIsRest && s.disabled]}
                  onPress={() => addRunning(d.key)}
                  disabled={dayIsRest}
                  testID={`cal-add-running-${d.key}`}
                >
                  <Ionicons name="walk" size={14} color={dayIsRest ? '#52525B' : '#00F5B0'} />
                  <Text style={[s.addBtnText, dayIsRest && { color: '#52525B' }]}>Corrida</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.addBtn, dayHasActivity && s.disabled]}
                  onPress={() => setAsRest(d.key)}
                  disabled={dayHasActivity}
                  testID={`cal-add-rest-${d.key}`}
                >
                  <Ionicons name="moon" size={14} color={dayHasActivity ? '#52525B' : '#60A5FA'} />
                  <Text style={[s.addBtnText, dayHasActivity && { color: '#52525B' }]}>Descanso</Text>
                </TouchableOpacity>
                {items.length > 0 && (
                  <TouchableOpacity
                    style={s.clearBtn}
                    onPress={() => clearDay(d.key)}
                    testID={`cal-clear-${d.key}`}
                  >
                    <Ionicons name="trash-outline" size={14} color="#EF4444" />
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        })}

        <View style={{ height: 60 }} />
      </ScrollView>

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
                    onPress={() => pickerDay && addWorkout(pickerDay, w)}
                  >
                    <Ionicons name="barbell" size={16} color="#3B82F6" />
                    <Text style={s.workoutPillText}>{w.name}</Text>
                    <Ionicons name="chevron-forward" size={16} color="#52525B" />
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
            <TouchableOpacity style={s.cancelBtn} onPress={() => { setWorkoutPickerOpen(false); setPickerDay(null); }}>
              <Text style={s.cancelBtnText}>Voltar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeScreen>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <View style={s.legendItem}>
      <View style={[s.legendDot, { backgroundColor: color }]} />
      <Text style={s.legendLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  scrollContent: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 20 },
  headerBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingTop: 6, paddingBottom: 18,
  },
  headerTitle: { color: '#FFF', fontSize: 28, fontWeight: '900', letterSpacing: -0.5 },
  iconBtn: {
    width: 44, height: 44, borderRadius: 14, borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    alignItems: 'center', justifyContent: 'center',
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  intro: { color: '#A1A1AA', fontSize: 14, lineHeight: 21, marginBottom: 18 },

  // REPEAT CARD
  repeatCard: { borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', padding: 16, marginBottom: 14 },
  repeatRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  repeatLeft: { flexDirection: 'row', alignItems: 'center', flex: 1, gap: 14 },
  repeatIconWrap: {
    width: 50, height: 50, borderRadius: 16, backgroundColor: 'rgba(0,245,176,0.14)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(0,245,176,0.20)',
  },
  repeatTitle: { color: '#FFF', fontSize: 17, fontWeight: '800' },
  repeatSub: { color: '#A1A1AA', fontSize: 13, marginTop: 2, lineHeight: 18 },

  // LEGEND
  legendRow: { flexDirection: 'row', gap: 12, flexWrap: 'wrap', marginBottom: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendLabel: { color: '#A1A1AA', fontSize: 10, fontWeight: '700', letterSpacing: 0.3 },

  // TABS
  tabsRow: { paddingRight: 20, gap: 8, marginBottom: 18 },
  tabWrap: {},
  tabPill: {
    paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)',
    flexDirection: 'row', alignItems: 'center', gap: 6,
  },
  tabText: { color: '#A1A1AA', fontWeight: '800', fontSize: 12 },
  tabTextActive: { color: '#000' },
  tabStatusDot: { width: 7, height: 7, borderRadius: 4 },

  // DAY BLOCK
  dayBlock: {
    marginBottom: 16, borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)',
    overflow: 'hidden',
  },
  dayHead: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 14, paddingVertical: 12,
    borderBottomWidth: 1,
  },
  dateBadge: {
    width: 56, height: 56, borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center', justifyContent: 'center',
  },
  dateShort: { color: '#A1A1AA', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  dateNum: { fontSize: 22, fontWeight: '900' },
  dayTitle: { color: '#FFF', fontSize: 15, fontWeight: '800' },
  dayStatus: { fontSize: 11, fontWeight: '700', marginTop: 3, letterSpacing: 0.2 },
  bellBtn: {
    width: 38, height: 38, borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)',
    alignItems: 'center', justifyContent: 'center',
  },

  // ITEMS
  itemsList: { paddingHorizontal: 14, paddingTop: 12, gap: 8 },
  itemRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 12, paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderWidth: 1,
  },
  itemIcon: {
    width: 34, height: 34, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1,
  },
  itemTypeText: { fontSize: 13, fontWeight: '800' },
  itemSub: { color: '#A1A1AA', fontSize: 10, marginTop: 2 },
  removeIconBtn: {
    width: 28, height: 28, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },

  // ACTIONS
  actionsRow: {
    flexDirection: 'row', gap: 6, padding: 12, flexWrap: 'wrap',
  },
  addBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 10, paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  addBtnText: { color: '#FFF', fontSize: 11, fontWeight: '800' },
  disabled: { opacity: 0.5 },
  clearBtn: {
    width: 30, height: 30, borderRadius: 999,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(239,68,68,0.10)',
    borderWidth: 1, borderColor: 'rgba(239,68,68,0.30)',
    marginLeft: 'auto',
  },

  // MODAL
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#0A0A0A',
    borderTopLeftRadius: 28, borderTopRightRadius: 28,
    paddingHorizontal: 20, paddingTop: 12, paddingBottom: 30,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)',
  },
  sheetHandle: {
    width: 38, height: 4, borderRadius: 2,
    backgroundColor: '#3F3F46', alignSelf: 'center', marginBottom: 14,
  },
  sheetTitle: { color: '#FFF', fontSize: 20, fontWeight: '900' },
  sheetSub: { color: '#A1A1AA', fontSize: 13, marginTop: 4, marginBottom: 18 },
  workoutPill: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 14, paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)',
    marginBottom: 8,
  },
  workoutPillText: { flex: 1, color: '#FFF', fontWeight: '800', fontSize: 13 },
  emptyWk: { color: '#A1A1AA', fontSize: 14, fontWeight: '700', marginTop: 8 },
  emptyWkSub: { color: '#71717A', fontSize: 12, marginTop: 2 },
  cancelBtn: { marginTop: 14, paddingVertical: 12, alignItems: 'center', borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)' },
  cancelBtnText: { color: '#A1A1AA', fontWeight: '800', fontSize: 13 },
});
