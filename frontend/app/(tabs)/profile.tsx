import { View, Text, StyleSheet, ScrollView, SafeAreaView, TouchableOpacity, RefreshControl, Alert } from 'react-native';
import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Profile {
  user_id: string;
  email: string;
  name: string;
  picture: string;
  streak: number;
  level: number;
  xp: number;
  total_workouts: number;
  total_prs: number;
  achievements_count: number;
  nutrition_goals: { calories: number; protein: number; carbs: number; fat: number };
}

export default function ProfileScreen() {
  const { user, logout } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchProfile = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/profile`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (res.ok) setProfile(await res.json());
    } catch (e) { console.log(e); }
  };

  useEffect(() => { fetchProfile(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchProfile();
    setRefreshing(false);
  }, []);

  const handleLogout = () => {
    Alert.alert('Sair', 'Deseja realmente sair?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: logout },
    ]);
  };

  const levelNames = ['Novato', 'Iniciante', 'Regular', 'Intermediário', 'Avançado', 'Elite', 'Mestre', 'Lendário', 'Imortal', 'Divino'];
  const levelName = levelNames[Math.min((profile?.level || 1) - 1, levelNames.length - 1)];

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}>
        <Text style={styles.title}>Perfil</Text>

        {/* User Info */}
        <View style={styles.userCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{user?.name?.charAt(0) || 'U'}</Text>
          </View>
          <Text style={styles.userName}>{user?.name || 'Atleta'}</Text>
          <Text style={styles.userEmail}>{user?.email || ''}</Text>
          <View style={styles.levelBadge}>
            <Text style={styles.levelText}>{levelName} • Nível {profile?.level || 1}</Text>
          </View>
        </View>

        {/* Stats */}
        <View style={styles.statsGrid}>
          <View style={styles.statItem}>
            <Ionicons name="flame" size={20} color="#FFFFFF" />
            <Text style={styles.statValue}>{profile?.streak || 0}</Text>
            <Text style={styles.statLabel}>Streak</Text>
          </View>
          <View style={styles.statItem}>
            <Ionicons name="barbell" size={20} color="#FFFFFF" />
            <Text style={styles.statValue}>{profile?.total_workouts || 0}</Text>
            <Text style={styles.statLabel}>Treinos</Text>
          </View>
          <View style={styles.statItem}>
            <Ionicons name="trophy" size={20} color="#FFFFFF" />
            <Text style={styles.statValue}>{profile?.total_prs || 0}</Text>
            <Text style={styles.statLabel}>PRs</Text>
          </View>
          <View style={styles.statItem}>
            <Ionicons name="medal" size={20} color="#FFFFFF" />
            <Text style={styles.statValue}>{profile?.achievements_count || 0}</Text>
            <Text style={styles.statLabel}>Conquistas</Text>
          </View>
        </View>

        {/* Nutrition Goals */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Metas Nutricionais</Text>
          <View style={styles.goalsGrid}>
            <View style={styles.goalItem}>
              <Text style={styles.goalValue}>{profile?.nutrition_goals?.calories || 2000}</Text>
              <Text style={styles.goalLabel}>Calorias</Text>
            </View>
            <View style={styles.goalItem}>
              <Text style={styles.goalValue}>{profile?.nutrition_goals?.protein || 150}g</Text>
              <Text style={styles.goalLabel}>Proteína</Text>
            </View>
            <View style={styles.goalItem}>
              <Text style={styles.goalValue}>{profile?.nutrition_goals?.carbs || 250}g</Text>
              <Text style={styles.goalLabel}>Carbos</Text>
            </View>
            <View style={styles.goalItem}>
              <Text style={styles.goalValue}>{profile?.nutrition_goals?.fat || 70}g</Text>
              <Text style={styles.goalLabel}>Gordura</Text>
            </View>
          </View>
        </View>

        {/* Logout */}
        <TouchableOpacity testID="logout-btn" style={styles.logoutBtn} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={20} color="#EF4444" />
          <Text style={styles.logoutText}>Sair da Conta</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  scroll: { flex: 1 },
  scrollContent: { padding: 24, paddingBottom: 100 },
  title: { fontSize: 28, fontWeight: '900', color: '#FFFFFF', letterSpacing: -0.5, marginBottom: 24 },
  userCard: { backgroundColor: '#0A0A0A', borderRadius: 16, padding: 24, marginBottom: 24, borderWidth: 1, borderColor: '#27272A', alignItems: 'center' },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  avatarText: { fontSize: 24, fontWeight: '900', color: '#000000' },
  userName: { fontSize: 20, fontWeight: '700', color: '#FFFFFF' },
  userEmail: { fontSize: 14, color: '#71717A', marginTop: 4 },
  levelBadge: { marginTop: 12, backgroundColor: '#121212', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: '#27272A' },
  levelText: { fontSize: 12, color: '#A1A1AA', fontWeight: '600' },
  statsGrid: { flexDirection: 'row', gap: 8, marginBottom: 24 },
  statItem: { flex: 1, backgroundColor: '#0A0A0A', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#27272A', alignItems: 'center', gap: 4 },
  statValue: { fontSize: 20, fontWeight: '800', color: '#FFFFFF' },
  statLabel: { fontSize: 10, color: '#71717A', textTransform: 'uppercase', letterSpacing: 0.5 },
  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#FFFFFF', marginBottom: 12 },
  goalsGrid: { flexDirection: 'row', gap: 8 },
  goalItem: { flex: 1, backgroundColor: '#0A0A0A', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#27272A', alignItems: 'center' },
  goalValue: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  goalLabel: { fontSize: 10, color: '#71717A', marginTop: 4, textTransform: 'uppercase' },
  logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 16, borderRadius: 12, borderWidth: 1, borderColor: '#27272A', marginTop: 12 },
  logoutText: { fontSize: 14, fontWeight: '600', color: '#EF4444' },
});
