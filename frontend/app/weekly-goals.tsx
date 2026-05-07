import { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal, TextInput, Alert, RefreshControl, ActivityIndicator, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import SafeScreen from '../components/SafeScreen';
import { ListSkeleton } from '../components/Skeleton';
import { haptic } from '../lib/haptic';
import { useAuth } from '../context/AuthContext';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface GoalType {
  id: string;
  label: string;
  unit: string;
  default: number;
  icon: string;
  category?: string;
  absolute?: boolean;
  lower_better?: boolean;
}

interface Goal {
  goal_id: string;
  type: string;
  target: number;
  progress: number;
  percent: number;
  completed: boolean;
  label: string;
  unit: string;
  icon: string;
  week_start: string;
  week_end: string;
}

export default function WeeklyGoalsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [completedGoals, setCompletedGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [weekRange, setWeekRange] = useState({ start: '', end: '' });
  const [limit, setLimit] = useState(1);
  const [isPro, setIsPro] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [types, setTypes] = useState<GoalType[]>([]);
  const [selectedType, setSelectedType] = useState<GoalType | null>(null);
  const [target, setTarget] = useState('');
  const [creating, setCreating] = useState(false);

  const fetchGoals = async () => {
    try {
      const t = await AsyncStorage.getItem('session_token');
      const h = { Authorization: `Bearer ${t}` };
      const [gRes, tRes] = await Promise.all([
        fetch(`${BACKEND_URL}/api/weekly-goals`, { headers: h }),
        fetch(`${BACKEND_URL}/api/weekly-goals/types`, { headers: h }),
      ]);
      if (gRes.ok) {
        const j = await gRes.json();
        setGoals(j.goals || []);
        setCompletedGoals(j.completed_goals || []);
        setWeekRange({ start: j.week_start, end: j.week_end });
        setLimit(j.limit);
        setIsPro(j.is_pro);
      }
      if (tRes.ok) {
        const j = await tRes.json();
        setTypes(j.types || []);
      }
    } catch {}
    setLoading(false);
  };

  useEffect(() => { fetchGoals(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchGoals();
    setRefreshing(false);
  }, []);

  const openCreate = () => {
    if (!isPro && goals.length >= 1) {
      Alert.alert(
        'Limite atingido',
        'Usuários Free podem ter 1 meta semanal ativa. Faça upgrade para Pro para metas ilimitadas!',
        [
          { text: 'Cancelar' },
          { text: 'Ver Pro', onPress: () => router.push('/paywall') },
        ]
      );
      return;
    }
    haptic.light();
    setSelectedType(null);
    setTarget('');
    setShowCreate(true);
  };

  const submitCreate = async () => {
    if (!selectedType) {
      Alert.alert('Erro', 'Escolha um tipo de meta');
      return;
    }
    const num = parseFloat(target.replace(',', '.'));
    if (!num || num <= 0) {
      Alert.alert('Erro', 'Defina um valor positivo para a meta');
      return;
    }
    setCreating(true);
    try {
      const t = await AsyncStorage.getItem('session_token');
      const r = await fetch(`${BACKEND_URL}/api/weekly-goals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
        body: JSON.stringify({ type: selectedType.id, target: num }),
      });
      if (r.ok) {
        haptic.success();
        setShowCreate(false);
        await fetchGoals();
      } else if (r.status === 403) {
        Alert.alert('Limite atingido', 'Usuários Free têm 1 meta. Vire Pro para ilimitadas!', [
          { text: 'Cancelar' }, { text: 'Ver Pro', onPress: () => router.push('/paywall') },
        ]);
      } else if (r.status === 409) {
        Alert.alert('Meta duplicada', 'Você já tem uma meta deste tipo nesta semana');
      } else {
        const j = await r.json().catch(() => ({}));
        Alert.alert('Erro', j.detail || 'Falha ao criar meta');
      }
    } catch {
      Alert.alert('Erro', 'Falha de conexão');
    }
    setCreating(false);
  };

  const deleteGoal = (goal: Goal) => {
    Alert.alert(
      'Excluir meta?',
      `${goal.label} será removida.`,
      [
        { text: 'Cancelar' },
        {
          text: 'Excluir', style: 'destructive',
          onPress: async () => {
            haptic.medium();
            try {
              const t = await AsyncStorage.getItem('session_token');
              await fetch(`${BACKEND_URL}/api/weekly-goals/${goal.goal_id}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${t}` },
              });
              fetchGoals();
            } catch {}
          },
        },
      ]
    );
  };

  const completeGoal = async (goal: Goal) => {
    haptic.success();
    try {
      const t = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/weekly-goals/${goal.goal_id}/complete`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${t}` },
      });
      fetchGoals();
    } catch {}
  };

  return (
    <SafeScreen>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.title}>Metas</Text>
        <TouchableOpacity testID="add-goal-btn" onPress={openCreate} style={styles.addBtn}>
          <Ionicons name="add" size={22} color="#000" />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 80 + insets.bottom }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}
      >
        <View style={styles.weekBanner}>
          <Ionicons name="flag" size={16} color="#A1A1AA" />
          <Text style={styles.weekText}>Suas metas continuam até você concluir</Text>
          {!isPro && (
            <View style={styles.limitPill}>
              <Text style={styles.limitText}>{goals.length}/{limit} ativas</Text>
            </View>
          )}
        </View>

        {loading ? (
          <ListSkeleton rows={2} height={120} />
        ) : goals.length === 0 && completedGoals.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyEmoji}>🎯</Text>
            <Text style={styles.emptyTitle}>Sem metas ainda</Text>
            <Text style={styles.emptyDesc}>Defina objetivos para se manter focado</Text>
            <TouchableOpacity testID="empty-create-btn" style={styles.emptyBtn} onPress={openCreate}>
              <Ionicons name="add" size={16} color="#000" />
              <Text style={styles.emptyBtnText}>Criar Primeira Meta</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {goals.length > 0 && (
              <Text style={styles.sectHeader}>Ativas · {goals.length}</Text>
            )}
            {goals.map((g) => (
              <View key={g.goal_id} style={styles.goalCard}>
                <View style={styles.goalHead}>
                  <Text style={styles.goalIcon}>{g.icon}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.goalLabel}>{g.label}</Text>
                    <Text style={styles.goalNumbers}>
                      <Text style={styles.goalProgress}>{g.progress}</Text>
                      <Text style={styles.goalTarget}> / {g.target} {g.unit}</Text>
                    </Text>
                  </View>
                  <TouchableOpacity testID={`delete-goal-${g.goal_id}`} onPress={() => deleteGoal(g)} style={styles.delBtn}>
                    <Ionicons name="trash-outline" size={16} color="#71717A" />
                  </TouchableOpacity>
                </View>
                <View style={styles.barBg}>
                  <View
                    style={[
                      styles.barFill,
                      { width: `${Math.min(g.percent, 100)}%`, backgroundColor: '#FFD400' },
                    ]}
                  />
                </View>
                <View style={styles.cardFooter}>
                  <Text style={styles.percentText}>{g.percent}% · {g.progress}/{g.target}</Text>
                  <TouchableOpacity
                    testID={`complete-goal-${g.goal_id}`}
                    onPress={() => completeGoal(g)}
                    style={styles.doneBtn}
                  >
                    <Ionicons name="checkmark" size={14} color="#10B981" />
                    <Text style={styles.doneBtnText}>Concluir</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}

            {completedGoals.length > 0 && (
              <>
                <Text style={[styles.sectHeader, { marginTop: 22 }]}>
                  Concluídas · {completedGoals.length}
                </Text>
                {completedGoals.map((g) => (
                  <View key={g.goal_id} style={[styles.goalCard, styles.goalCardDone]}>
                    <View style={styles.goalHead}>
                      <Text style={styles.goalIcon}>{g.icon}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.goalLabel}>{g.label}</Text>
                        <Text style={styles.goalNumbers}>
                          <Text style={[styles.goalProgress, { color: '#10B981' }]}>{g.progress}</Text>
                          <Text style={styles.goalTarget}> / {g.target} {g.unit}</Text>
                        </Text>
                      </View>
                      <TouchableOpacity testID={`delete-completed-${g.goal_id}`} onPress={() => deleteGoal(g)} style={styles.delBtn}>
                        <Ionicons name="close" size={14} color="#52525B" />
                      </TouchableOpacity>
                    </View>
                    <View style={styles.doneRow}>
                      <Ionicons name="checkmark-circle" size={14} color="#10B981" />
                      <Text style={styles.donePercent}>Concluída</Text>
                    </View>
                  </View>
                ))}
              </>
            )}

            {!isPro && goals.length >= 1 && (
              <TouchableOpacity testID="upgrade-banner" style={styles.upgradeBanner} onPress={() => router.push('/paywall')}>
                <Ionicons name="flash" size={18} color="#000" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.upTitle}>Quer mais metas ativas?</Text>
                  <Text style={styles.upSub}>Pro tem metas ilimitadas + Coach AI</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#000" />
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>

      {/* Create Modal */}
      <Modal visible={showCreate} animationType="slide" transparent onRequestClose={() => setShowCreate(false)}>
        <View style={styles.overlay}>
          <View style={[styles.modalCard, { paddingBottom: 18 + Math.max(insets.bottom, Platform.OS === 'android' ? 16 : 0) }]}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>Nova Meta Semanal</Text>
              <TouchableOpacity testID="close-create-modal" onPress={() => setShowCreate(false)}>
                <Ionicons name="close" size={22} color="#FFF" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 480 }} keyboardShouldPersistTaps="handled">
              <Text style={styles.fieldLabel}>Tipo de Meta</Text>
              {(['training', 'nutrition', 'body', 'running'] as const).map((cat) => {
                const catTypes = types.filter((t) => (t.category || 'training') === cat);
                if (catTypes.length === 0) return null;
                const catLabels: Record<string, string> = { training: '🏋️ Treino', nutrition: '🥗 Nutrição', body: '📏 Corpo', running: '🏃 Corrida' };
                return (
                  <View key={cat} style={{ marginBottom: 8 }}>
                    <Text style={styles.catSub}>{catLabels[cat]}</Text>
                    <View style={styles.typeGrid}>
                      {catTypes.map((t) => (
                        <TouchableOpacity
                          key={t.id}
                          testID={`type-${t.id}`}
                          onPress={() => { haptic.light(); setSelectedType(t); if (!target) setTarget(String(t.default)); }}
                          style={[styles.typePill, selectedType?.id === t.id && styles.typePillActive]}
                        >
                          <Text style={styles.typeEmoji}>{t.icon}</Text>
                          <Text style={[styles.typeLabel, selectedType?.id === t.id && styles.typeLabelActive]}>{t.label}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                );
              })}

              {selectedType && (
                <>
                  <Text style={styles.fieldLabel}>Alvo Semanal ({selectedType.unit})</Text>
                  <TextInput
                    testID="target-input"
                    style={styles.input}
                    placeholder={`ex: ${selectedType.default}`}
                    placeholderTextColor="#52525B"
                    keyboardType="decimal-pad"
                    value={target}
                    onChangeText={setTarget}
                  />
                </>
              )}
            </ScrollView>

            <View style={styles.modalFoot}>
              <TouchableOpacity style={[styles.btnSec]} onPress={() => setShowCreate(false)} disabled={creating}>
                <Text style={styles.btnSecText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="confirm-create-btn"
                style={[styles.btnPrim, (!selectedType || creating) && { opacity: 0.4 }]}
                onPress={submitCreate}
                disabled={!selectedType || creating}
              >
                {creating ? <ActivityIndicator size="small" color="#000" /> : <Ionicons name="checkmark" size={16} color="#000" />}
                <Text style={styles.btnPrimText}>{creating ? 'Salvando...' : 'Criar Meta'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: '#1F1F22' },
  backBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '800', color: '#FFF' },
  addBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#FFF', alignItems: 'center', justifyContent: 'center' },
  weekBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, backgroundColor: '#0a0a0a', borderColor: '#1F1F22', borderWidth: 1, borderRadius: 10, marginBottom: 14 },
  weekText: { color: '#A1A1AA', fontSize: 12, fontWeight: '600', flex: 1 },
  limitPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12, backgroundColor: '#27272A' },
  limitText: { color: '#FFF', fontSize: 11, fontWeight: '800' },
  empty: { padding: 36, alignItems: 'center', gap: 8 },
  emptyEmoji: { fontSize: 56, marginBottom: 4 },
  emptyTitle: { color: '#FFF', fontSize: 17, fontWeight: '800' },
  emptyDesc: { color: '#A1A1AA', fontSize: 13, textAlign: 'center', marginBottom: 16 },
  emptyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFF', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
  emptyBtnText: { color: '#000', fontWeight: '800', fontSize: 13 },
  goalCard: { backgroundColor: '#0a0a0a', borderColor: '#27272A', borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 10 },
  goalCardDone: { borderColor: 'rgba(16,185,129,0.4)', backgroundColor: '#0c1f0a', opacity: 0.85 },
  sectHeader: { color: '#A1A1AA', fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 8 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  doneBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(16,185,129,0.4)', backgroundColor: 'rgba(16,185,129,0.1)' },
  doneBtnText: { color: '#10B981', fontSize: 11, fontWeight: '800' },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
  donePercent: { color: '#10B981', fontSize: 11, fontWeight: '700' },
  goalHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  goalIcon: { fontSize: 28 },
  goalLabel: { color: '#A1A1AA', fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  goalNumbers: { marginTop: 2 },
  goalProgress: { color: '#FFF', fontSize: 22, fontWeight: '900' },
  goalTarget: { color: '#71717A', fontSize: 13, fontWeight: '600' },
  doneBadge: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  delBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  barBg: { height: 8, backgroundColor: '#1F1F22', borderRadius: 4, overflow: 'hidden', marginTop: 12 },
  barFill: { height: '100%', borderRadius: 4 },
  percentText: { color: '#71717A', fontSize: 11, fontWeight: '700', marginTop: 6, textAlign: 'right' },
  upgradeBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFD400', padding: 14, borderRadius: 12, marginTop: 14 },
  upTitle: { color: '#000', fontSize: 14, fontWeight: '900' },
  upSub: { color: '#000', fontSize: 11, opacity: 0.7, fontWeight: '700' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#0a0a0a', borderTopLeftRadius: 22, borderTopRightRadius: 22, borderColor: '#27272A', borderWidth: 1, padding: 18, maxHeight: '90%' },
  modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  modalTitle: { color: '#FFF', fontSize: 18, fontWeight: '900' },
  fieldLabel: { color: '#71717A', fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8, marginTop: 8 },
  catSub: { color: '#A1A1AA', fontSize: 11, fontWeight: '800', marginTop: 6, marginBottom: 6 },
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  typePill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#000' },
  typePillActive: { backgroundColor: '#FFF', borderColor: '#FFF' },
  typeEmoji: { fontSize: 14 },
  typeLabel: { color: '#A1A1AA', fontSize: 12, fontWeight: '700' },
  typeLabelActive: { color: '#000' },
  input: { backgroundColor: '#000', borderColor: '#27272A', borderWidth: 1, borderRadius: 10, padding: 12, color: '#FFF', fontSize: 18, fontWeight: '800', marginBottom: 16 },
  modalFoot: { flexDirection: 'row', gap: 8, marginTop: 8 },
  btnSec: { flex: 1, padding: 14, borderRadius: 10, borderColor: '#27272A', borderWidth: 1, alignItems: 'center' },
  btnSecText: { color: '#FFF', fontWeight: '700' },
  btnPrim: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, padding: 14, borderRadius: 10, backgroundColor: '#FFF' },
  btnPrimText: { color: '#000', fontWeight: '800' },
});
