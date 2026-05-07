import { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../context/ThemeContext';
import { haptic } from '../lib/haptic';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Goal {
  goal_id: string;
  type: string;
  target: number;
  progress: number;
  percent: number;
  label: string;
  unit: string;
  icon: string;
  category?: string;
  is_custom?: boolean;
  name?: string;
}

export default function ActiveGoalsCard() {
  const router = useRouter();
  const { theme } = useTheme();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [completedCount, setCompletedCount] = useState(0);
  const [loaded, setLoaded] = useState(false);

  const fetchGoals = async () => {
    try {
      const t = await AsyncStorage.getItem('session_token');
      const r = await fetch(`${BACKEND_URL}/api/weekly-goals`, {
        headers: { Authorization: `Bearer ${t}` },
      });
      if (r.ok) {
        const j = await r.json();
        setGoals(j.goals || []);
        setCompletedCount((j.completed_goals || []).length);
      }
    } catch {}
    setLoaded(true);
  };

  useEffect(() => { fetchGoals(); }, []);
  useFocusEffect(useCallback(() => { fetchGoals(); }, []));

  const completeGoal = async (goalId: string) => {
    haptic.success();
    try {
      const t = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/weekly-goals/${goalId}/complete`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${t}` },
      });
      fetchGoals();
    } catch {}
  };

  // ALWAYS visible: empty state if no active goals
  if (loaded && goals.length === 0) {
    return (
      <TouchableOpacity
        testID="empty-goals-cta"
        style={[styles.emptyCard, { borderColor: theme.borderColor, backgroundColor: theme.bgCard }]}
        onPress={() => { haptic.light(); router.push('/weekly-goals'); }}
        activeOpacity={0.85}
      >
        <View style={[styles.emptyIcon, { backgroundColor: theme.accentSoft }]}>
          <Ionicons name="flag-outline" size={20} color={theme.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.emptyTitle}>Nenhuma meta ativa</Text>
          <Text style={styles.emptySub}>Toque para criar uma nova meta</Text>
        </View>
        <Ionicons name="add-circle" size={24} color={theme.accent} />
      </TouchableOpacity>
    );
  }

  if (!loaded) return null;

  return (
    <View style={[styles.card, { borderColor: theme.borderColor, backgroundColor: theme.bgCard }]}>
      <TouchableOpacity
        testID="active-goals-header"
        style={styles.header}
        onPress={() => { haptic.light(); router.push('/weekly-goals'); }}
        activeOpacity={0.85}
      >
        <View style={[styles.iconBox, { backgroundColor: theme.accentSoft }]}>
          <Ionicons name="flag" size={16} color={theme.accent} />
        </View>
        <Text style={styles.title}>Metas Ativas</Text>
        <View style={styles.countPill}>
          <Text style={styles.countText}>{goals.length}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color="#71717A" />
      </TouchableOpacity>

      <View style={styles.list}>
        {goals.map((g) => {
          const isCustom = g.is_custom || g.type === 'custom' || !g.target;
          return (
            <View
              key={g.goal_id}
              style={[styles.row, { borderColor: theme.borderColor }]}
            >
              <TouchableOpacity
                testID={`mini-complete-${g.goal_id}`}
                onPress={() => completeGoal(g.goal_id)}
                style={[styles.rowCheck, { borderColor: theme.accent }]}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                {isCustom ? (
                  <Text style={styles.rowName} numberOfLines={2}>{g.label}</Text>
                ) : (
                  <>
                    <Text style={styles.rowLabel} numberOfLines={1}>{g.label}</Text>
                    <Text style={styles.rowProgress} numberOfLines={1}>
                      <Text style={styles.rowProgValue}>{fmtNum(g.progress)}</Text>
                      <Text style={styles.rowProgTarget}> / {fmtNum(g.target)} {g.unit}</Text>
                    </Text>
                  </>
                )}
              </View>
              <Text style={styles.rowIcon}>{g.icon || '🎯'}</Text>
            </View>
          );
        })}
        {/* Add new goal button */}
        <TouchableOpacity
          testID="add-goal-mini"
          style={[styles.rowAdd, { borderColor: theme.borderColor }]}
          onPress={() => { haptic.light(); router.push('/weekly-goals'); }}
          activeOpacity={0.85}
        >
          <View style={[styles.rowAddIcon, { borderColor: theme.accent }]}>
            <Ionicons name="add" size={16} color={theme.accent} />
          </View>
          <Text style={[styles.rowAddText, { color: theme.accent }]}>Nova meta</Text>
        </TouchableOpacity>
      </View>

      {completedCount > 0 && (
        <TouchableOpacity
          testID="view-completed-link"
          style={styles.completedRow}
          onPress={() => router.push('/weekly-goals')}
        >
          <Ionicons name="checkmark-circle" size={12} color="#10B981" />
          <Text style={styles.completedText}>
            {completedCount} concluída{completedCount !== 1 ? 's' : ''}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 100) return Math.round(n).toString();
  if (Math.abs(n) >= 10) return (Math.round(n * 10) / 10).toString();
  return (Math.round(n * 100) / 100).toString();
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, marginVertical: 8, paddingTop: 12, paddingBottom: 6, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingBottom: 4 },
  iconBox: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  title: { color: '#FFF', fontSize: 14, fontWeight: '900', flex: 1, letterSpacing: -0.2 },
  countPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: '#1F1F22' },
  countText: { color: '#FFF', fontSize: 11, fontWeight: '900' },
  goalCard: { width: 160, backgroundColor: '#000', borderWidth: 1, borderRadius: 12, padding: 10, gap: 4 },
  miniCheckRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  miniCheck: { width: 18, height: 18, borderRadius: 9, borderWidth: 2 },
  goalIcon: { fontSize: 20 },
  goalLabel: { color: '#A1A1AA', fontSize: 10, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 4 },
  goalNameCustom: { color: '#FFF', fontSize: 13, fontWeight: '700', marginTop: 6, lineHeight: 16 },
  goalNumbers: { marginTop: 2 },
  goalProg: { color: '#FFF', fontSize: 16, fontWeight: '900' },
  goalTarget: { color: '#71717A', fontSize: 11, fontWeight: '600' },
  addCard: { width: 96, backgroundColor: '#000', borderWidth: 1, borderRadius: 12, padding: 10, alignItems: 'center', justifyContent: 'center', gap: 6 },
  addIcon: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  addText: { fontSize: 11, fontWeight: '800', textAlign: 'center', lineHeight: 14 },
  // Vertical list styles
  list: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 4, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#000', borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12 },
  rowCheck: { width: 22, height: 22, borderRadius: 11, borderWidth: 2 },
  rowName: { color: '#FFF', fontSize: 14, fontWeight: '700', lineHeight: 19 },
  rowLabel: { color: '#A1A1AA', fontSize: 10, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4 },
  rowProgress: { marginTop: 2 },
  rowProgValue: { color: '#FFF', fontSize: 15, fontWeight: '900' },
  rowProgTarget: { color: '#71717A', fontSize: 11, fontWeight: '600' },
  rowIcon: { fontSize: 20 },
  rowAdd: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderStyle: 'dashed', borderRadius: 12, paddingVertical: 12 },
  rowAddIcon: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  rowAddText: { fontSize: 13, fontWeight: '800' },
  completedRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, paddingVertical: 6, marginTop: 4 },
  completedText: { color: '#10B981', fontSize: 11, fontWeight: '700' },
  emptyCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, marginVertical: 8, borderWidth: 1, borderRadius: 14 },
  emptyIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  emptySub: { color: '#A1A1AA', fontSize: 11, marginTop: 2, fontWeight: '600' },
});
