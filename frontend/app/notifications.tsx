import { View, Text, StyleSheet, ScrollView,  TouchableOpacity, Switch, Alert, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useState, useEffect } from 'react';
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
  meal_reminder: boolean;
  meal_times: string[];
  streak_reminder: boolean;
  streak_time: string;
}

export default function NotificationsScreen() {
  const router = useRouter();
  const [prefs, setPrefs] = useState<NotifPrefs>({
    workout_reminder: true,
    workout_time: '07:00',
    meal_reminder: true,
    meal_times: ['08:00', '12:00', '19:00'],
    streak_reminder: true,
    streak_time: '20:00',
  });
  const [hasPermission, setHasPermission] = useState(false);

  useEffect(() => {
    checkPermissions();
    fetchPrefs();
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
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPrefs(data);
      }
    } catch (e) { console.log(e); }
  };

  const updatePrefs = async (newPrefs: NotifPrefs) => {
    setPrefs(newPrefs);
    try {
      const token = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/notifications/preferences`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(newPrefs),
      });
      await scheduleNotifications(newPrefs);
    } catch (e) { console.log(e); }
  };

  const scheduleNotifications = async (p: NotifPrefs) => {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!hasPermission) return;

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
    if (p.meal_reminder && p.meal_times.length > 0) {
      for (const time of p.meal_times) {
        const [h, m] = time.split(':').map(Number);
        await Notifications.scheduleNotificationAsync({
          content: { title: 'Registre sua Refeição 🍎', body: 'Mantenha seu registro nutricional em dia.' },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: h, minute: m },
        });
      }
    }
  };

  const timeOptions = ['06:00', '07:00', '08:00', '09:00', '12:00', '18:00', '19:00', '20:00', '21:00'];

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity testID="notif-back-btn" onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notificações</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {!hasPermission && (
          <TouchableOpacity testID="enable-notif-btn" style={styles.permissionBanner} onPress={requestPermissions}>
            <Ionicons name="notifications-off-outline" size={20} color="#EF4444" />
            <Text style={styles.permissionText}>Ativar Notificações</Text>
            <Ionicons name="chevron-forward" size={16} color="#71717A" />
          </TouchableOpacity>
        )}

        {/* Workout Reminder */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIcon}>
              <Ionicons name="barbell-outline" size={18} color="#FFFFFF" />
            </View>
            <Text style={styles.sectionTitle}>Lembrete de Treino</Text>
            <Switch
              testID="workout-reminder-switch"
              value={prefs.workout_reminder}
              onValueChange={(v) => updatePrefs({ ...prefs, workout_reminder: v })}
              trackColor={{ false: '#27272A', true: '#FFFFFF' }}
              thumbColor={prefs.workout_reminder ? '#000000' : '#71717A'}
            />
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

        {/* Meal Reminder */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIcon}>
              <Ionicons name="nutrition-outline" size={18} color="#FFFFFF" />
            </View>
            <Text style={styles.sectionTitle}>Lembrete de Refeição</Text>
            <Switch
              testID="meal-reminder-switch"
              value={prefs.meal_reminder}
              onValueChange={(v) => updatePrefs({ ...prefs, meal_reminder: v })}
              trackColor={{ false: '#27272A', true: '#FFFFFF' }}
              thumbColor={prefs.meal_reminder ? '#000000' : '#71717A'}
            />
          </View>
          {prefs.meal_reminder && (
            <Text style={styles.mealTimesText}>Lembretes: {prefs.meal_times.join(', ')}</Text>
          )}
        </View>

        {/* Streak Reminder */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIcon}>
              <Ionicons name="flame-outline" size={18} color="#FFFFFF" />
            </View>
            <Text style={styles.sectionTitle}>Lembrete de Streak</Text>
            <Switch
              testID="streak-reminder-switch"
              value={prefs.streak_reminder}
              onValueChange={(v) => updatePrefs({ ...prefs, streak_reminder: v })}
              trackColor={{ false: '#27272A', true: '#FFFFFF' }}
              thumbColor={prefs.streak_reminder ? '#000000' : '#71717A'}
            />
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
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#27272A' },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  scroll: { flex: 1 },
  scrollContent: { padding: 24 },
  permissionBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#1A0000', borderRadius: 12, padding: 14, marginBottom: 24, borderWidth: 1, borderColor: '#EF444430' },
  permissionText: { flex: 1, fontSize: 14, fontWeight: '600', color: '#EF4444' },
  section: { backgroundColor: '#0A0A0A', borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: '#27272A' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sectionIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#27272A', alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { flex: 1, fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
  timeRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  timePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: '#27272A' },
  timePillActive: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  timeText: { fontSize: 12, color: '#A1A1AA', fontWeight: '600' },
  timeTextActive: { color: '#000000' },
  mealTimesText: { fontSize: 12, color: '#71717A', marginTop: 8, marginLeft: 44 },
});
