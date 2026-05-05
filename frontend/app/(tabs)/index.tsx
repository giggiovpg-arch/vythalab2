import { View, Text, StyleSheet, ScrollView, SafeAreaView, RefreshControl, TouchableOpacity } from 'react-native';
import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'expo-router';
import { useAuth } from '../../context/AuthContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';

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
  const { user } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchDashboard = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const response = await fetch(`${BACKEND_URL}/api/dashboard`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (response.ok) {
        const json = await response.json();
        setData(json);
      }
    } catch (e) {
      console.log('Dashboard fetch error:', e);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchDashboard();
    setRefreshing(false);
  }, []);

  const calorieProgress = data ? Math.min(data.today_calories / data.nutrition_goals.calories, 1) : 0;
  const xpProgress = data ? Math.min(data.xp / data.xp_to_next_level, 1) : 0;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFFFFF" />}
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>Olá, {user?.name?.split(' ')[0] || 'Atleta'}</Text>
            <Text style={styles.subGreeting}>Vamos treinar hoje?</Text>
          </View>
          <View style={styles.streakBadge}>
            <Text style={styles.streakIcon}>🔥</Text>
            <Text style={styles.streakText}>{data?.streak || 0}</Text>
          </View>
        </View>

        {/* Level Card */}
        <View style={styles.levelCard}>
          <View style={styles.levelHeader}>
            <Text style={styles.levelName}>{data?.level_name || 'Novato'}</Text>
            <Text style={styles.levelNumber}>Nível {data?.level || 1}</Text>
          </View>
          <View style={styles.xpBarBg}>
            <View style={[styles.xpBarFill, { width: `${xpProgress * 100}%` }]} />
          </View>
          <Text style={styles.xpText}>{data?.xp || 0} / {data?.xp_to_next_level || 500} XP</Text>
        </View>

        {/* Stats Grid */}
        <View style={styles.statsGrid}>
          <View style={styles.statCard}>
            <Ionicons name="barbell-outline" size={24} color="#FFFFFF" />
            <Text style={styles.statValue}>{data?.workouts_this_week || 0}</Text>
            <Text style={styles.statLabel}>Treinos essa semana</Text>
          </View>
          <View style={styles.statCard}>
            <Ionicons name="trending-up-outline" size={24} color="#FFFFFF" />
            <Text style={styles.statValue}>{data?.total_volume_week ? `${Math.round(data.total_volume_week)}kg` : '0kg'}</Text>
            <Text style={styles.statLabel}>Volume semanal</Text>
          </View>
        </View>

        {/* Nutrition Progress */}
        <View style={styles.nutritionCard}>
          <Text style={styles.sectionTitle}>Nutrição Hoje</Text>
          <View style={styles.macroRow}>
            <View style={styles.macroItem}>
              <Text style={styles.macroValue}>{Math.round(data?.today_calories || 0)}</Text>
              <Text style={styles.macroLabel}>/ {data?.nutrition_goals?.calories || 2000} kcal</Text>
            </View>
            <View style={styles.macroItem}>
              <Text style={styles.macroValue}>{Math.round(data?.today_protein || 0)}g</Text>
              <Text style={styles.macroLabel}>Proteína</Text>
            </View>
          </View>
          <View style={styles.progressBarBg}>
            <View style={[styles.progressBarFill, { width: `${calorieProgress * 100}%` }]} />
          </View>
        </View>

        {/* Quick Actions */}
        <Text style={styles.sectionTitle}>Ações Rápidas</Text>
        <View style={styles.actionsGrid}>
          <TouchableOpacity testID="quick-action-run" style={styles.actionCard} onPress={() => router.push('/run-tracker')}>
            <Ionicons name="footsteps-outline" size={28} color="#FFFFFF" />
            <Text style={styles.actionText}>Corrida GPS</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="quick-action-progress" style={styles.actionCard} onPress={() => router.push('/progress')}>
            <Ionicons name="analytics-outline" size={28} color="#FFFFFF" />
            <Text style={styles.actionText}>Progresso</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="quick-action-notifications" style={styles.actionCard} onPress={() => router.push('/notifications')}>
            <Ionicons name="notifications-outline" size={28} color="#FFFFFF" />
            <Text style={styles.actionText}>Lembretes</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  scroll: { flex: 1 },
  scrollContent: { padding: 24, paddingBottom: 100 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  greeting: { fontSize: 28, fontWeight: '900', color: '#FFFFFF', letterSpacing: -0.5 },
  subGreeting: { fontSize: 14, color: '#A1A1AA', marginTop: 4 },
  streakBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#121212', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: '#27272A' },
  streakIcon: { fontSize: 18 },
  streakText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF', marginLeft: 4 },
  levelCard: { backgroundColor: '#0A0A0A', borderRadius: 16, padding: 20, marginBottom: 24, borderWidth: 1, borderColor: '#27272A' },
  levelHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  levelName: { fontSize: 18, fontWeight: '700', color: '#FFFFFF' },
  levelNumber: { fontSize: 14, color: '#A1A1AA', fontWeight: '500' },
  xpBarBg: { height: 6, backgroundColor: '#27272A', borderRadius: 3, overflow: 'hidden' },
  xpBarFill: { height: 6, backgroundColor: '#FFFFFF', borderRadius: 3 },
  xpText: { fontSize: 12, color: '#71717A', marginTop: 8, textAlign: 'right' },
  statsGrid: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  statCard: { flex: 1, backgroundColor: '#0A0A0A', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#27272A', alignItems: 'center', gap: 8 },
  statValue: { fontSize: 24, fontWeight: '800', color: '#FFFFFF' },
  statLabel: { fontSize: 11, color: '#71717A', textAlign: 'center', textTransform: 'uppercase', letterSpacing: 0.5 },
  nutritionCard: { backgroundColor: '#0A0A0A', borderRadius: 16, padding: 20, marginBottom: 24, borderWidth: 1, borderColor: '#27272A' },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#FFFFFF', marginBottom: 16 },
  macroRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  macroItem: { alignItems: 'center' },
  macroValue: { fontSize: 22, fontWeight: '800', color: '#FFFFFF' },
  macroLabel: { fontSize: 12, color: '#71717A', marginTop: 2 },
  progressBarBg: { height: 8, backgroundColor: '#27272A', borderRadius: 4, overflow: 'hidden' },
  progressBarFill: { height: 8, backgroundColor: '#FFFFFF', borderRadius: 4 },
  actionsGrid: { flexDirection: 'row', gap: 12 },
  actionCard: { flex: 1, backgroundColor: '#0A0A0A', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#27272A', alignItems: 'center', gap: 8 },
  actionText: { fontSize: 11, color: '#A1A1AA', textAlign: 'center', fontWeight: '600' },
});
