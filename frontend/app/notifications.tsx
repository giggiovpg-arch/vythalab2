import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Switch, Alert, Modal, TextInput, KeyboardAvoidingView, Platform } from 'react-native';
import SafeScreen from '../components/SafeScreen';
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

interface NotifPrefs {
  workout_reminder: boolean;
  workout_time: string;
  workout_dismissed?: boolean;
  meal_reminder: boolean;
  meal_times: string[];
  meal_dismissed?: boolean;
  streak_reminder: boolean;
  streak_time: string;
  streak_dismissed?: boolean;
}

interface CustomReminder {
  reminder_id: string;
  name: string;
  time: string;
  days: number[]; // 0=Mon..6=Sun
  enabled: boolean;
}

const DAY_LABELS = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM'];
// Map JS Date.getDay (0=Sun..6=Sat) to expo Notifications weekday (1=Sun..7=Sat).
// Our internal day is 0=Mon..6=Sun. Convert: expo_weekday = (day === 6 ? 1 : day + 2)
const ourDayToExpoWeekday = (d: number) => (d === 6 ? 1 : d + 2);

export default function NotificationsScreen() {
  const router = useRouter();
  const [prefs, setPrefs] = useState<NotifPrefs>({
    workout_reminder: true,
    workout_time: '07:00',
    workout_dismissed: false,
    meal_reminder: true,
    meal_times: ['08:00', '12:00', '19:00'],
    meal_dismissed: false,
    streak_reminder: true,
    streak_time: '20:00',
    streak_dismissed: false,
  });
  const [reminders, setReminders] = useState<CustomReminder[]>([]);
  const [hasPermission, setHasPermission] = useState(false);

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newHour, setNewHour] = useState('08');
  const [newMin, setNewMin] = useState('00');
  const [newDays, setNewDays] = useState<number[]>([0, 1, 2, 3, 4]);

  useEffect(() => {
    checkPermissions();
    fetchPrefs();
    fetchReminders();
  }, []);

  const checkPermissions = async () => {
    const { status } = await Notifications.getPermissionsAsync();
    setHasPermission(status === 'granted');
  };

  const requestPermissions = async () => {
    const { status } = await Notifications.requestPermissionsAsync();
    setHasPermission(status === 'granted');
    if (status !== 'granted') {
      Alert.alert('Permissão Negada', 'Ative as notificações nas configurações do dispositivo.');
    }
  };

  const fetchPrefs = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/notifications/preferences`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setPrefs(await res.json());
    } catch (e) { console.log(e); }
  };

  const fetchReminders = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/notifications/reminders`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setReminders(await res.json());
    } catch (e) { console.log(e); }
  }, []);

  const updatePrefs = async (newPrefs: NotifPrefs) => {
    setPrefs(newPrefs);
    try {
      const token = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/notifications/preferences`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(newPrefs),
      });
      await scheduleAll(newPrefs, reminders);
    } catch (e) { console.log(e); }
  };

  const dismissDefault = (which: 'workout' | 'meal' | 'streak') => {
    const labels = { workout: 'Treino', meal: 'Refeição', streak: 'Streak' } as const;
    Alert.alert(
      'Excluir lembrete padrão?',
      `O lembrete "${labels[which]}" será removido. Você pode restaurar depois.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: () => {
            const updated: NotifPrefs = { ...prefs };
            if (which === 'workout') { updated.workout_dismissed = true; updated.workout_reminder = false; }
            if (which === 'meal') { updated.meal_dismissed = true; updated.meal_reminder = false; }
            if (which === 'streak') { updated.streak_dismissed = true; updated.streak_reminder = false; }
            updatePrefs(updated);
          },
        },
      ],
    );
  };

  const restoreDefaults = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/notifications/restore-defaults`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPrefs(data);
        await scheduleAll(data, reminders);
      }
    } catch (e) { console.log(e); }
  };

  const scheduleAll = async (p: NotifPrefs, customs: CustomReminder[]) => {
    try {
      await Notifications.cancelAllScheduledNotificationsAsync();
    } catch {}
    if (!hasPermission) return;
    // System reminders (existing)
    if (p.workout_reminder) {
      const [h, m] = p.workout_time.split(':').map(Number);
      await Notifications.scheduleNotificationAsync({
        content: { title: 'Hora de Treinar! 💪', body: 'Seu treino de hoje está esperando.' },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: h, minute: m },
      });
    }
    if (p.streak_reminder) {
      const [h, m] = p.streak_time.split(':').map(Number);
      await Notifications.scheduleNotificationAsync({
        content: { title: 'Mantenha seu Streak! 🔥', body: 'Não esqueça de registrar sua atividade.' },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: h, minute: m },
      });
    }
    if (p.meal_reminder) {
      for (const t of p.meal_times) {
        const [h, m] = t.split(':').map(Number);
        await Notifications.scheduleNotificationAsync({
          content: { title: 'Registre sua Refeição 🍎', body: 'Mantenha seu registro nutricional em dia.' },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: h, minute: m },
        });
      }
    }
    // Custom reminders — one weekly trigger per selected day
    for (const r of customs) {
      if (!r.enabled) continue;
      const [h, m] = r.time.split(':').map(Number);
      for (const d of r.days) {
        try {
          await Notifications.scheduleNotificationAsync({
            content: { title: r.name, body: 'Lembrete personalizado' },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
              weekday: ourDayToExpoWeekday(d),
              hour: h,
              minute: m,
            },
          });
        } catch (e) { console.log('schedule err', e); }
      }
    }
  };

  const toggleDayInForm = (d: number) => {
    setNewDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort()));
  };

  const sanitize = (s: string, max: number) => {
    const num = s.replace(/[^0-9]/g, '');
    return num.slice(0, 2);
  };

  const createReminder = async () => {
    const name = newName.trim();
    if (!name) return Alert.alert('Erro', 'Digite um nome para o lembrete');
    const h = parseInt(newHour) || 0;
    const m = parseInt(newMin) || 0;
    if (h > 23 || m > 59) return Alert.alert('Erro', 'Horário inválido');
    if (newDays.length === 0) return Alert.alert('Erro', 'Selecione pelo menos um dia');
    const time = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/notifications/reminders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name, time, days: newDays, enabled: true }),
      });
      if (res.ok) {
        const created = await res.json();
        const next = [...reminders, created];
        setReminders(next);
        await scheduleAll(prefs, next);
        // reset & close
        setCreateOpen(false);
        setNewName('');
        setNewHour('08');
        setNewMin('00');
        setNewDays([0, 1, 2, 3, 4]);
      } else {
        const err = await res.json().catch(() => ({}));
        Alert.alert('Erro', err.detail || 'Falha ao criar lembrete');
      }
    } catch (e) {
      Alert.alert('Erro', 'Falha de conexão');
    }
  };

  const toggleReminder = async (r: CustomReminder) => {
    const newEnabled = !r.enabled;
    const next = reminders.map((x) => (x.reminder_id === r.reminder_id ? { ...x, enabled: newEnabled } : x));
    setReminders(next);
    try {
      const token = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/notifications/reminders/${r.reminder_id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ enabled: newEnabled }),
      });
      await scheduleAll(prefs, next);
    } catch (e) { console.log(e); }
  };

  const deleteReminder = (r: CustomReminder) => {
    Alert.alert('Excluir lembrete?', `"${r.name}" será removido.`, [
      { text: 'Cancelar' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: async () => {
          try {
            const token = await AsyncStorage.getItem('session_token');
            await fetch(`${BACKEND_URL}/api/notifications/reminders/${r.reminder_id}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${token}` },
            });
            const next = reminders.filter((x) => x.reminder_id !== r.reminder_id);
            setReminders(next);
            await scheduleAll(prefs, next);
          } catch (e) { console.log(e); }
        },
      },
    ]);
  };

  const renderDays = (days: number[]) => {
    if (days.length === 7) return 'Todos os dias';
    if (days.length === 5 && [0, 1, 2, 3, 4].every((d) => days.includes(d))) return 'Dias úteis';
    if (days.length === 2 && days.includes(5) && days.includes(6)) return 'Fins de semana';
    return days.map((d) => DAY_LABELS[d]).join(' · ');
  };

  return (
    <SafeScreen includeBottom>
      <View style={styles.header}>
        <TouchableOpacity testID="notif-back-btn" onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Lembretes</Text>
        <TouchableOpacity testID="add-reminder-btn" onPress={() => setCreateOpen(true)}>
          <Ionicons name="add" size={24} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {!hasPermission && (
          <TouchableOpacity testID="enable-notif-btn" style={styles.permissionBanner} onPress={requestPermissions}>
            <Ionicons name="notifications-off-outline" size={20} color="#EF4444" />
            <Text style={styles.permissionText}>Ativar Notificações</Text>
            <Ionicons name="chevron-forward" size={16} color="#71717A" />
          </TouchableOpacity>
        )}

        {/* Custom Reminders */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitleBig}>Meus Lembretes</Text>
          <TouchableOpacity testID="add-reminder-btn-2" onPress={() => setCreateOpen(true)} style={styles.addBtn}>
            <Ionicons name="add" size={14} color="#000" />
            <Text style={styles.addBtnText}>Novo</Text>
          </TouchableOpacity>
        </View>

        {reminders.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="notifications-outline" size={26} color="#52525B" />
            <Text style={styles.emptyTitle}>Nenhum lembrete personalizado</Text>
            <Text style={styles.emptySub}>Crie lembretes para hidratação, suplementos, alongamento, etc.</Text>
          </View>
        ) : (
          reminders.map((r) => (
            <View key={r.reminder_id} style={styles.reminderCard} testID={`reminder-${r.reminder_id}`}>
              <View style={[styles.reminderTime, !r.enabled && styles.dimmed]}>
                <Text style={styles.reminderTimeText}>{r.time}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.reminderName, !r.enabled && styles.dimmedText]} numberOfLines={1}>{r.name}</Text>
                <Text style={[styles.reminderDays, !r.enabled && styles.dimmedText]}>{renderDays(r.days)}</Text>
              </View>
              <Switch
                testID={`reminder-toggle-${r.reminder_id}`}
                value={r.enabled}
                onValueChange={() => toggleReminder(r)}
                trackColor={{ false: '#27272A', true: '#22C55E' }}
                thumbColor="#FFF"
              />
              <TouchableOpacity testID={`reminder-delete-${r.reminder_id}`} onPress={() => deleteReminder(r)} style={styles.delBtn}>
                <Ionicons name="trash-outline" size={18} color="#71717A" />
              </TouchableOpacity>
            </View>
          ))
        )}

        {/* System Reminders */}
        {(!prefs.workout_dismissed || !prefs.meal_dismissed || !prefs.streak_dismissed) && (
          <Text style={[styles.sectionTitleBig, { marginTop: 24 }]}>Lembretes do Sistema</Text>
        )}

        {!prefs.workout_dismissed && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionIcon}>
                <Ionicons name="barbell-outline" size={18} color="#FFFFFF" />
              </View>
              <Text style={styles.sectionTitle}>Treino</Text>
              <Switch
                testID="workout-reminder-switch"
                value={prefs.workout_reminder}
                onValueChange={(v) => updatePrefs({ ...prefs, workout_reminder: v })}
                trackColor={{ false: '#27272A', true: '#FFFFFF' }}
                thumbColor={prefs.workout_reminder ? '#000000' : '#71717A'}
              />
              <TouchableOpacity testID="workout-dismiss-btn" onPress={() => dismissDefault('workout')} style={styles.dismissBtn}>
                <Ionicons name="trash-outline" size={16} color="#71717A" />
              </TouchableOpacity>
            </View>
            {prefs.workout_reminder && (
              <View style={styles.timeRow}>
                {['06:00', '07:00', '08:00', '09:00'].map((t) => (
                  <TouchableOpacity key={t} style={[styles.timePill, prefs.workout_time === t && styles.timePillActive]} onPress={() => updatePrefs({ ...prefs, workout_time: t })}>
                    <Text style={[styles.timeText, prefs.workout_time === t && styles.timeTextActive]}>{t}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        )}

        {!prefs.meal_dismissed && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionIcon}>
                <Ionicons name="nutrition-outline" size={18} color="#FFFFFF" />
              </View>
              <Text style={styles.sectionTitle}>Refeição</Text>
              <Switch
                testID="meal-reminder-switch"
                value={prefs.meal_reminder}
                onValueChange={(v) => updatePrefs({ ...prefs, meal_reminder: v })}
                trackColor={{ false: '#27272A', true: '#FFFFFF' }}
                thumbColor={prefs.meal_reminder ? '#000000' : '#71717A'}
              />
              <TouchableOpacity testID="meal-dismiss-btn" onPress={() => dismissDefault('meal')} style={styles.dismissBtn}>
                <Ionicons name="trash-outline" size={16} color="#71717A" />
              </TouchableOpacity>
            </View>
            {prefs.meal_reminder && <Text style={styles.mealTimesText}>Lembretes: {prefs.meal_times.join(', ')}</Text>}
          </View>
        )}

        {!prefs.streak_dismissed && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionIcon}>
                <Ionicons name="flame-outline" size={18} color="#FFFFFF" />
              </View>
              <Text style={styles.sectionTitle}>Streak</Text>
              <Switch
                testID="streak-reminder-switch"
                value={prefs.streak_reminder}
                onValueChange={(v) => updatePrefs({ ...prefs, streak_reminder: v })}
                trackColor={{ false: '#27272A', true: '#FFFFFF' }}
                thumbColor={prefs.streak_reminder ? '#000000' : '#71717A'}
              />
              <TouchableOpacity testID="streak-dismiss-btn" onPress={() => dismissDefault('streak')} style={styles.dismissBtn}>
                <Ionicons name="trash-outline" size={16} color="#71717A" />
              </TouchableOpacity>
            </View>
            {prefs.streak_reminder && (
              <View style={styles.timeRow}>
                {['19:00', '20:00', '21:00'].map((t) => (
                  <TouchableOpacity key={t} style={[styles.timePill, prefs.streak_time === t && styles.timePillActive]} onPress={() => updatePrefs({ ...prefs, streak_time: t })}>
                    <Text style={[styles.timeText, prefs.streak_time === t && styles.timeTextActive]}>{t}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        )}

        {(prefs.workout_dismissed || prefs.meal_dismissed || prefs.streak_dismissed) && (
          <TouchableOpacity testID="restore-defaults-btn" onPress={restoreDefaults} style={styles.restoreBtn}>
            <Ionicons name="refresh-outline" size={16} color="#A1A1AA" />
            <Text style={styles.restoreBtnText}>Restaurar lembretes padrão</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* Create Reminder Modal */}
      <Modal visible={createOpen} animationType="slide" transparent onRequestClose={() => setCreateOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Novo Lembrete</Text>
            <Text style={styles.sheetSub}>Personalize quando você quer ser notificado</Text>

            {/* Name */}
            <Text style={styles.fieldLabel}>Nome</Text>
            <TextInput
              testID="new-reminder-name"
              style={styles.fieldInput}
              placeholder="Ex: Tomar Whey, Beber Água..."
              placeholderTextColor="#52525B"
              value={newName}
              onChangeText={setNewName}
              maxLength={60}
            />

            {/* Time */}
            <Text style={styles.fieldLabel}>Horário</Text>
            <View style={styles.timeInputRow}>
              <TextInput
                testID="new-reminder-hour"
                style={styles.timeInput}
                value={newHour}
                onChangeText={(s) => setNewHour(sanitize(s, 23))}
                keyboardType="numeric"
                maxLength={2}
                placeholder="HH"
                placeholderTextColor="#52525B"
                selectTextOnFocus
              />
              <Text style={styles.timeColon}>:</Text>
              <TextInput
                testID="new-reminder-min"
                style={styles.timeInput}
                value={newMin}
                onChangeText={(s) => setNewMin(sanitize(s, 59))}
                keyboardType="numeric"
                maxLength={2}
                placeholder="MM"
                placeholderTextColor="#52525B"
                selectTextOnFocus
              />
            </View>

            {/* Days */}
            <Text style={styles.fieldLabel}>Dias da semana</Text>
            <View style={styles.daysRow}>
              {DAY_LABELS.map((label, idx) => {
                const active = newDays.includes(idx);
                return (
                  <TouchableOpacity
                    key={idx}
                    testID={`new-reminder-day-${idx}`}
                    onPress={() => toggleDayInForm(idx)}
                    style={[styles.dayChip, active && styles.dayChipActive]}
                  >
                    <Text style={[styles.dayChipText, active && styles.dayChipTextActive]}>{label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.quickBtnsRow}>
              <TouchableOpacity onPress={() => setNewDays([0, 1, 2, 3, 4, 5, 6])} style={styles.quickBtn}>
                <Text style={styles.quickBtnText}>Todos</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setNewDays([0, 1, 2, 3, 4])} style={styles.quickBtn}>
                <Text style={styles.quickBtnText}>Dias úteis</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setNewDays([5, 6])} style={styles.quickBtn}>
                <Text style={styles.quickBtnText}>Fim de semana</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.sheetActions}>
              <TouchableOpacity onPress={() => setCreateOpen(false)} style={[styles.sheetBtn, styles.sheetBtnGhost]}>
                <Text style={styles.sheetBtnGhostText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="save-reminder-btn" onPress={createReminder} style={[styles.sheetBtn, styles.sheetBtnPrimary]}>
                <Text style={styles.sheetBtnPrimaryText}>Salvar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#27272A' },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  scroll: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 40 },
  permissionBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#1A0000', borderRadius: 12, padding: 14, marginBottom: 16, borderWidth: 1, borderColor: '#EF444430' },
  permissionText: { flex: 1, fontSize: 14, fontWeight: '600', color: '#EF4444' },

  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sectionTitleBig: { color: '#FFF', fontSize: 16, fontWeight: '900' },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#FFF', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 7 },
  addBtnText: { color: '#000', fontSize: 12, fontWeight: '800' },

  emptyBox: { backgroundColor: '#0A0A0A', borderRadius: 14, padding: 28, alignItems: 'center', borderWidth: 1, borderColor: '#27272A', borderStyle: 'dashed', marginBottom: 8 },
  emptyTitle: { color: '#A1A1AA', fontSize: 13, fontWeight: '700', marginTop: 10 },
  emptySub: { color: '#71717A', fontSize: 11, textAlign: 'center', marginTop: 4 },

  reminderCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0A0A0A', borderRadius: 14, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: '#27272A', gap: 10 },
  reminderTime: { backgroundColor: '#18181B', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', minWidth: 60 },
  reminderTimeText: { color: '#FFF', fontSize: 14, fontWeight: '900', letterSpacing: 0.3 },
  reminderName: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  reminderDays: { color: '#71717A', fontSize: 11, marginTop: 2 },
  delBtn: { padding: 4 },
  dismissBtn: { padding: 6, marginLeft: 4 },
  restoreBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 16, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A' },
  restoreBtnText: { color: '#A1A1AA', fontSize: 13, fontWeight: '600' },
  dimmed: { opacity: 0.4 },
  dimmedText: { color: '#71717A' },

  // System sections (kept compact)
  section: { backgroundColor: '#0A0A0A', borderRadius: 14, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: '#27272A' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sectionIcon: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#27272A', alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  timeRow: { flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' },
  timePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: '#27272A' },
  timePillActive: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  timeText: { fontSize: 12, color: '#A1A1AA', fontWeight: '600' },
  timeTextActive: { color: '#000000' },
  mealTimesText: { fontSize: 12, color: '#71717A', marginTop: 8, marginLeft: 42 },

  // Modal sheet
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#0A0A0A', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 12, paddingHorizontal: 20, paddingBottom: 28, borderWidth: 1, borderColor: '#1F1F22' },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#27272A', marginBottom: 12 },
  sheetTitle: { color: '#FFF', fontSize: 18, fontWeight: '900', textAlign: 'center' },
  sheetSub: { color: '#71717A', fontSize: 11, textAlign: 'center', marginBottom: 18, fontWeight: '600' },
  fieldLabel: { color: '#A1A1AA', fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6, marginTop: 8 },
  fieldInput: { backgroundColor: '#121214', color: '#FFF', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, fontSize: 14, fontWeight: '600', borderWidth: 1, borderColor: '#27272A' },
  timeInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  timeInput: { backgroundColor: '#121214', color: '#FFF', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 14, fontSize: 22, fontWeight: '900', textAlign: 'center', borderWidth: 1, borderColor: '#27272A', flex: 1, letterSpacing: 1 },
  timeColon: { color: '#FFF', fontSize: 24, fontWeight: '900' },
  daysRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 4, marginBottom: 8 },
  dayChip: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#121214' },
  dayChipActive: { backgroundColor: '#FFF', borderColor: '#FFF' },
  dayChipText: { color: '#A1A1AA', fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
  dayChipTextActive: { color: '#000' },
  quickBtnsRow: { flexDirection: 'row', gap: 6, marginBottom: 16 },
  quickBtn: { flex: 1, paddingVertical: 7, alignItems: 'center', borderRadius: 7, borderWidth: 1, borderColor: '#27272A' },
  quickBtnText: { color: '#A1A1AA', fontSize: 10, fontWeight: '700' },
  sheetActions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  sheetBtn: { flex: 1, paddingVertical: 14, alignItems: 'center', borderRadius: 10 },
  sheetBtnGhost: { backgroundColor: '#121214', borderWidth: 1, borderColor: '#27272A' },
  sheetBtnGhostText: { color: '#A1A1AA', fontSize: 13, fontWeight: '700' },
  sheetBtnPrimary: { backgroundColor: '#FFF' },
  sheetBtnPrimaryText: { color: '#000', fontSize: 13, fontWeight: '800' },
});
