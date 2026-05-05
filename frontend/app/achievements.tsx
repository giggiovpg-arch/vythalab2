import { View, Text, StyleSheet, ScrollView,  RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Achievement {
  id: string;
  name: string;
  description: string;
  xp: number;
  unlocked: boolean;
}

export default function AchievementsScreen() {
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const fetchAchievements = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/achievements`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (res.ok) setAchievements(await res.json());
    } catch (e) { console.log(e); }
  };

  useEffect(() => { fetchAchievements(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchAchievements();
    setRefreshing(false);
  }, []);

  const unlockedCount = achievements.filter(a => a.unlocked).length;
  const totalXP = achievements.filter(a => a.unlocked).reduce((sum, a) => sum + a.xp, 0);

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}>
        <Text style={styles.title}>Conquistas</Text>

        {/* Summary */}
        <View style={styles.summaryRow}>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryValue}>{unlockedCount}</Text>
            <Text style={styles.summaryLabel}>Desbloqueadas</Text>
          </View>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryValue}>{achievements.length}</Text>
            <Text style={styles.summaryLabel}>Total</Text>
          </View>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryValue}>{totalXP}</Text>
            <Text style={styles.summaryLabel}>XP Ganho</Text>
          </View>
        </View>

        {/* Progress Bar */}
        <View style={styles.progressSection}>
          <View style={styles.progressBarBg}>
            <View style={[styles.progressBarFill, { width: `${achievements.length > 0 ? (unlockedCount / achievements.length) * 100 : 0}%` }]} />
          </View>
          <Text style={styles.progressText}>{unlockedCount}/{achievements.length} conquistas</Text>
        </View>

        {/* Achievements List */}
        {achievements.map((ach) => (
          <View key={ach.id} style={[styles.achievementCard, !ach.unlocked && styles.achievementLocked]}>
            <View style={[styles.achievementIcon, ach.unlocked && styles.achievementIconUnlocked]}>
              <Ionicons name={ach.unlocked ? 'trophy' : 'lock-closed-outline'} size={20} color={ach.unlocked ? '#000000' : '#71717A'} />
            </View>
            <View style={styles.achievementInfo}>
              <Text style={[styles.achievementName, !ach.unlocked && styles.textMuted]}>{ach.name}</Text>
              <Text style={styles.achievementDesc}>{ach.description}</Text>
            </View>
            <Text style={[styles.achievementXP, ach.unlocked && styles.xpUnlocked]}>+{ach.xp} XP</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  scroll: { flex: 1 },
  scrollContent: { padding: 24, paddingBottom: 100 },
  title: { fontSize: 28, fontWeight: '900', color: '#FFFFFF', letterSpacing: -0.5, marginBottom: 24 },
  summaryRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  summaryCard: { flex: 1, backgroundColor: '#0A0A0A', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#27272A', alignItems: 'center' },
  summaryValue: { fontSize: 22, fontWeight: '800', color: '#FFFFFF' },
  summaryLabel: { fontSize: 10, color: '#71717A', marginTop: 4, textTransform: 'uppercase', letterSpacing: 0.5 },
  progressSection: { marginBottom: 24 },
  progressBarBg: { height: 6, backgroundColor: '#27272A', borderRadius: 3, overflow: 'hidden', marginBottom: 6 },
  progressBarFill: { height: 6, backgroundColor: '#FFFFFF', borderRadius: 3 },
  progressText: { fontSize: 12, color: '#71717A', textAlign: 'right' },
  achievementCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0A0A0A', borderRadius: 12, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: '#27272A', gap: 12 },
  achievementLocked: { opacity: 0.5 },
  achievementIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#27272A', alignItems: 'center', justifyContent: 'center' },
  achievementIconUnlocked: { backgroundColor: '#FFFFFF' },
  achievementInfo: { flex: 1 },
  achievementName: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  achievementDesc: { fontSize: 12, color: '#71717A', marginTop: 2 },
  textMuted: { color: '#A1A1AA' },
  achievementXP: { fontSize: 12, fontWeight: '700', color: '#71717A' },
  xpUnlocked: { color: '#22C55E' },
});
