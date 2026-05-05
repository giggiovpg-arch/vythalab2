import { View, Text, StyleSheet, ScrollView, RefreshControl, TouchableOpacity, Modal, TextInput, Alert } from 'react-native';
import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'expo-router';
import { useAuth } from '../../context/AuthContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface DashboardData {
  workouts_this_week: number;
  total_volume_week: number;
  today_calories: number;
  today_protein: number;
  streak: number;
  level: number;
  level_name: string;
  xp: number;
  xp_to_next_level: number;
  nutrition_goals: { calories: number; protein: number; carbs: number; fat: number };
}

export default function DashboardScreen() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [showMeasurement, setShowMeasurement] = useState(false);
  const [weight, setWeight] = useState('');
  const [bodyFat, setBodyFat] = useState('');
  const [muscle, setMuscle] = useState('');

  const fetchDashboard = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/dashboard`, { headers: { 'Authorization': `Bearer ${token}` } });
      if (res.ok) setData(await res.json());
    } catch (e) { console.log(e); }
  };

  useEffect(() => { fetchDashboard(); }, []);
  const onRefresh = useCallback(async () => { setRefreshing(true); await fetchDashboard(); setRefreshing(false); }, []);

  const saveMeasurement = async () => {
    if (!weight && !bodyFat && !muscle) { Alert.alert('Erro', 'Preencha ao menos um campo'); return; }
    try {
      const token = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/measurements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ weight: parseFloat(weight) || null, body_fat: parseFloat(bodyFat) || null, muscle_mass: parseFloat(muscle) || null }),
      });
      setShowMeasurement(false);
      setWeight(''); setBodyFat(''); setMuscle('');
      Alert.alert('Salvo!', 'Medidas registradas com sucesso');
    } catch (e) { Alert.alert('Erro', 'Falha ao salvar'); }
  };

  const calorieProgress = data ? Math.min(data.today_calories / data.nutrition_goals.calories, 1) : 0;
  const xpProgress = data ? Math.min(data.xp / data.xp_to_next_level, 1) : 0;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}>
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>Olá, {user?.name?.split(' ')[0] || 'Atleta'}</Text>
            <Text style={styles.subGreeting}>Vamos treinar hoje?</Text>
          </View>
          <View style={styles.headerRight}>
            <TouchableOpacity testID="achievements-btn" onPress={() => router.push('/achievements')} style={styles.headerIcon}>
              <Ionicons name="trophy-outline" size={20} color="#A1A1AA" />
            </TouchableOpacity>
            <View style={styles.streakBadge}>
              <Text style={styles.streakIcon}>🔥</Text>
              <Text style={styles.streakText}>{data?.streak || 0}</Text>
            </View>
          </View>
        </View>

        {/* Level */}
        <View style={styles.levelCard}>
          <View style={styles.levelHeader}>
            <Text style={styles.levelName}>{data?.level_name || 'Novato'}</Text>
            <Text style={styles.levelNumber}>Nível {data?.level || 1}</Text>
          </View>
          <View style={styles.xpBarBg}><View style={[styles.xpBarFill, { width: `${xpProgress * 100}%` }]} /></View>
          <Text style={styles.xpText}>{data?.xp || 0} / {data?.xp_to_next_level || 500} XP</Text>
        </View>

        {/* Stats */}
        <View style={styles.statsGrid}>
          <View style={styles.statCard}>
            <Ionicons name="barbell-outline" size={22} color="#FFF" />
            <Text style={styles.statValue}>{data?.workouts_this_week || 0}</Text>
            <Text style={styles.statLabel}>Treinos</Text>
          </View>
          <View style={styles.statCard}>
            <Ionicons name="trending-up-outline" size={22} color="#FFF" />
            <Text style={styles.statValue}>{data?.total_volume_week ? `${Math.round(data.total_volume_week)}` : '0'}kg</Text>
            <Text style={styles.statLabel}>Volume</Text>
          </View>
        </View>

        {/* Nutrition */}
        <View style={styles.nutritionCard}>
          <Text style={styles.sectionTitle}>Nutrição Hoje</Text>
          <View style={styles.macroRow}>
            <View style={styles.macroItem}><Text style={styles.macroValue}>{Math.round(data?.today_calories || 0)}</Text><Text style={styles.macroLabel}>/ {data?.nutrition_goals?.calories || 2000} kcal</Text></View>
            <View style={styles.macroItem}><Text style={styles.macroValue}>{Math.round(data?.today_protein || 0)}g</Text><Text style={styles.macroLabel}>Proteína</Text></View>
          </View>
          <View style={styles.progressBarBg}><View style={[styles.progressBarFill, { width: `${calorieProgress * 100}%` }]} /></View>
        </View>

        {/* Quick Actions */}
        <Text style={styles.sectionTitle}>Ações Rápidas</Text>
        <View style={styles.actionsGrid}>
          <TouchableOpacity testID="quick-action-measure" style={styles.actionCard} onPress={() => setShowMeasurement(true)}>
            <Ionicons name="body-outline" size={26} color="#FFF" />
            <Text style={styles.actionText}>Medidas</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="quick-action-profile" style={styles.actionCard} onPress={() => router.push('/profile-settings')}>
            <Ionicons name="person-outline" size={26} color="#FFF" />
            <Text style={styles.actionText}>Perfil</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="quick-action-notifications" style={styles.actionCard} onPress={() => router.push('/notifications')}>
            <Ionicons name="notifications-outline" size={26} color="#FFF" />
            <Text style={styles.actionText}>Lembretes</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Measurement Modal */}
      <Modal visible={showMeasurement} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={() => setShowMeasurement(false)}><Ionicons name="close" size={24} color="#FFF" /></TouchableOpacity>
            <Text style={styles.modalTitle}>Registrar Medidas</Text>
            <TouchableOpacity testID="save-measurement-btn" onPress={saveMeasurement}><Text style={styles.saveText}>Salvar</Text></TouchableOpacity>
          </View>
          <View style={styles.modalBody}>
            <Text style={styles.inputLabel}>Peso (kg)</Text>
            <TextInput testID="weight-input" style={styles.input} placeholder="Ex: 75.5" placeholderTextColor="#71717A" keyboardType="numeric" value={weight} onChangeText={setWeight} />
            <Text style={styles.inputLabel}>Gordura Corporal (%)</Text>
            <TextInput testID="bodyfat-input" style={styles.input} placeholder="Ex: 15" placeholderTextColor="#71717A" keyboardType="numeric" value={bodyFat} onChangeText={setBodyFat} />
            <Text style={styles.inputLabel}>Massa Muscular (kg)</Text>
            <TextInput testID="muscle-input" style={styles.input} placeholder="Ex: 35" placeholderTextColor="#71717A" keyboardType="numeric" value={muscle} onChangeText={setMuscle} />
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  scroll: { flex: 1 },
  scrollContent: { padding: 24, paddingBottom: 100 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  greeting: { fontSize: 28, fontWeight: '900', color: '#FFF', letterSpacing: -0.5 },
  subGreeting: { fontSize: 14, color: '#A1A1AA', marginTop: 4 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerIcon: { padding: 6 },
  streakBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#121212', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: '#27272A' },
  streakIcon: { fontSize: 16 },
  streakText: { fontSize: 15, fontWeight: '700', color: '#FFF', marginLeft: 4 },
  levelCard: { backgroundColor: '#0A0A0A', borderRadius: 16, padding: 20, marginBottom: 24, borderWidth: 1, borderColor: '#27272A' },
  levelHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  levelName: { fontSize: 18, fontWeight: '700', color: '#FFF' },
  levelNumber: { fontSize: 14, color: '#A1A1AA', fontWeight: '500' },
  xpBarBg: { height: 6, backgroundColor: '#27272A', borderRadius: 3, overflow: 'hidden' },
  xpBarFill: { height: 6, backgroundColor: '#FFF', borderRadius: 3 },
  xpText: { fontSize: 12, color: '#71717A', marginTop: 8, textAlign: 'right' },
  statsGrid: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  statCard: { flex: 1, backgroundColor: '#0A0A0A', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#27272A', alignItems: 'center', gap: 6 },
  statValue: { fontSize: 22, fontWeight: '800', color: '#FFF' },
  statLabel: { fontSize: 10, color: '#71717A', textTransform: 'uppercase', letterSpacing: 0.5 },
  nutritionCard: { backgroundColor: '#0A0A0A', borderRadius: 16, padding: 20, marginBottom: 24, borderWidth: 1, borderColor: '#27272A' },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#FFF', marginBottom: 16 },
  macroRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  macroItem: { alignItems: 'center' },
  macroValue: { fontSize: 22, fontWeight: '800', color: '#FFF' },
  macroLabel: { fontSize: 12, color: '#71717A', marginTop: 2 },
  progressBarBg: { height: 8, backgroundColor: '#27272A', borderRadius: 4, overflow: 'hidden' },
  progressBarFill: { height: 8, backgroundColor: '#FFF', borderRadius: 4 },
  actionsGrid: { flexDirection: 'row', gap: 12 },
  actionCard: { flex: 1, backgroundColor: '#0A0A0A', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#27272A', alignItems: 'center', gap: 8 },
  actionText: { fontSize: 11, color: '#A1A1AA', textAlign: 'center', fontWeight: '600' },
  modalContainer: { flex: 1, backgroundColor: '#000' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#27272A' },
  modalTitle: { fontSize: 16, fontWeight: '700', color: '#FFF' },
  saveText: { fontSize: 14, fontWeight: '700', color: '#22C55E' },
  modalBody: { padding: 24 },
  inputLabel: { fontSize: 13, color: '#A1A1AA', fontWeight: '600', marginBottom: 6, marginTop: 12 },
  input: { backgroundColor: '#0A0A0A', borderRadius: 12, padding: 14, fontSize: 16, color: '#FFF', borderWidth: 1, borderColor: '#27272A' },
});
