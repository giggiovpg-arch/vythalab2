import { View, Text, StyleSheet, ScrollView, RefreshControl, TouchableOpacity, Modal, TextInput, Image, Alert } from 'react-native';
import SafeScreen from '../../components/SafeScreen';
import UpgradeBanner from '../../components/UpgradeBanner';
import StreakCard from '../../components/StreakCard';
import ActiveGoalsCard from '../../components/ActiveGoalsCard';
import { useTheme } from '../../context/ThemeContext';
import ProBadge from '../../components/ProBadge';
import TrainingPulse from '../../components/TrainingPulse';
import TodaysTraining from '../../components/TodaysTraining';
import PlateauAlert from '../../components/PlateauAlert';
import HealthConnectCard from '../../components/HealthConnectCard';
import AnimatedNumber from '../../components/AnimatedNumber';
import ProgressRing from '../../components/ProgressRing';
import { DashboardSkeleton } from '../../components/Skeleton';
import { useToast } from '../../components/Toast';
import { haptic } from '../../lib/haptic';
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

interface Supplement {
  supplement_id: string;
  name: string;
  quantity: string;
  unit: string;
}

export default function DashboardScreen() {
  const { theme } = useTheme();
  const cardTheme = { backgroundColor: theme.bgCard, borderColor: theme.borderColor };
  const { user } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [showMeasurement, setShowMeasurement] = useState(false);
  const [showAddSupplement, setShowAddSupplement] = useState(false);
  const [weight, setWeight] = useState('');
  const [bodyFat, setBodyFat] = useState('');
  const [muscle, setMuscle] = useState('');
  const [biceps, setBiceps] = useState('');
  const [chest, setChest] = useState('');
  const [waist, setWaist] = useState('');
  const [thighs, setThighs] = useState('');
  const [shoulders, setShoulders] = useState('');
  const [calves, setCalves] = useState('');
  // Water
  const [waterCups, setWaterCups] = useState(0);
  // Supplements
  const [supplements, setSupplements] = useState<Supplement[]>([]);
  const [takenSupplements, setTakenSupplements] = useState<string[]>([]);
  const [suppName, setSuppName] = useState('');
  const [suppQty, setSuppQty] = useState('');
  const [suppUnit, setSuppUnit] = useState('capsules');

  const getToken = async () => await AsyncStorage.getItem('session_token');
  const toast = useToast();
  const [initialLoading, setInitialLoading] = useState(true);

  const fetchDashboard = async () => {
    try {
      const token = await getToken();
      const h = { 'Authorization': `Bearer ${token}` };
      const [dashRes, waterRes, suppRes, suppTodayRes] = await Promise.all([
        fetch(`${BACKEND_URL}/api/dashboard`, { headers: h }),
        fetch(`${BACKEND_URL}/api/water`, { headers: h }),
        fetch(`${BACKEND_URL}/api/supplements`, { headers: h }),
        fetch(`${BACKEND_URL}/api/supplements/today`, { headers: h }),
      ]);
      if (dashRes.ok) setData(await dashRes.json());
      if (waterRes.ok) { const w = await waterRes.json(); setWaterCups(w.cups || 0); }
      if (suppRes.ok) setSupplements(await suppRes.json());
      if (suppTodayRes.ok) { const st = await suppTodayRes.json(); setTakenSupplements(st.taken || []); }
    } catch (e) { console.log(e); }
    finally { setInitialLoading(false); }
  };

  useEffect(() => { fetchDashboard(); }, []);
  const onRefresh = useCallback(async () => { setRefreshing(true); await fetchDashboard(); setRefreshing(false); }, []);

  const toggleWaterCup = async (index: number) => {
    const newCups = index + 1 <= waterCups ? index : index + 1;
    setWaterCups(newCups);
    haptic.light();
    if (newCups === 7) {
      haptic.success();
      toast.success('🎉 Meta de água atingida hoje!');
    }
    const token = await getToken();
    await fetch(`${BACKEND_URL}/api/water`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ cups: newCups }),
    });
  };

  const toggleSupplement = async (suppId: string) => {
    const newTaken = takenSupplements.includes(suppId)
      ? takenSupplements.filter(id => id !== suppId)
      : [...takenSupplements, suppId];
    setTakenSupplements(newTaken);
    const token = await getToken();
    await fetch(`${BACKEND_URL}/api/supplements/today`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ taken: newTaken }),
    });
  };

  const addSupplement = async () => {
    if (!suppName.trim()) { Alert.alert('Erro', 'Adicione o nome'); return; }
    const token = await getToken();
    const res = await fetch(`${BACKEND_URL}/api/supplements`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ name: suppName, quantity: suppQty || '1', unit: suppUnit }),
    });
    if (res.ok) {
      setShowAddSupplement(false);
      setSuppName(''); setSuppQty(''); setSuppUnit('capsules');
      fetchDashboard();
    }
  };

  const deleteSupplement = async (id: string) => {
    const token = await getToken();
    await fetch(`${BACKEND_URL}/api/supplements/${id}`, { method: 'DELETE', headers: { 'Authorization': `Bearer ${token}` } });
    fetchDashboard();
  };

  const saveMeasurement = async () => {
    if (!weight && !bodyFat && !muscle && !biceps && !chest && !waist && !thighs && !shoulders && !calves) { Alert.alert('Erro', 'Preencha ao menos um campo'); return; }
    const token = await getToken();
    await fetch(`${BACKEND_URL}/api/measurements`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({
        weight: parseFloat(weight) || null, body_fat: parseFloat(bodyFat) || null, muscle_mass: parseFloat(muscle) || null,
        biceps: parseFloat(biceps) || null, chest: parseFloat(chest) || null, waist: parseFloat(waist) || null,
        thighs: parseFloat(thighs) || null, shoulders: parseFloat(shoulders) || null, calves: parseFloat(calves) || null,
      }),
    });
    setShowMeasurement(false);
    setWeight(''); setBodyFat(''); setMuscle(''); setBiceps(''); setChest(''); setWaist(''); setThighs(''); setShoulders(''); setCalves('');
    Alert.alert('Salvo!', 'Medidas registradas');
    haptic.success();
    toast.success('Medidas registradas! 📏');
  };

  const calorieProgress = data ? Math.min(data.today_calories / data.nutrition_goals.calories, 1) : 0;
  const xpProgress = data ? Math.min(data.xp / data.xp_to_next_level, 1) : 0;

  if (initialLoading) {
    return (
      <SafeScreen>
        <DashboardSkeleton />
      </SafeScreen>
    );
  }

  return (
    <SafeScreen>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            {user?.picture ? (
              <Image source={{ uri: user.picture }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarPlaceholder]}>
                <Text style={styles.avatarLetter}>{(user?.name?.[0] || 'A').toUpperCase()}</Text>
              </View>
            )}
            <View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={styles.greeting}>Olá, {user?.name?.split(' ')[0] || 'Atleta'}</Text>
                {user?.is_pro ? <ProBadge size="sm" /> : null}
              </View>
              <Text style={styles.subGreeting}>Vamos treinar hoje?</Text>
            </View>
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

        <UpgradeBanner />

        <StreakCard />

        {/* Quick Actions (moved to top) */}
        <Text style={styles.sectionTitle}>Ações Rápidas</Text>
        <View style={styles.actionsGridTop}>
          <TouchableOpacity testID="quick-action-measure" style={[styles.actionCard, cardTheme]} onPress={() => setShowMeasurement(true)}>
            <Ionicons name="body-outline" size={24} color="#FFF" />
            <Text style={styles.actionText}>Medidas</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="quick-action-profile" style={[styles.actionCard, cardTheme]} onPress={() => router.push('/profile-settings')}>
            <Ionicons name="person-outline" size={24} color="#FFF" />
            <Text style={styles.actionText}>Perfil</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="quick-action-calendar" style={[styles.actionCard, cardTheme]} onPress={() => router.push('/calendar')}>
            <Ionicons name="calendar-outline" size={24} color="#FFF" />
            <Text style={styles.actionText}>Calendário</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="quick-action-notifications" style={[styles.actionCard, cardTheme]} onPress={() => router.push('/notifications')}>
            <Ionicons name="notifications-outline" size={24} color="#FFF" />
            <Text style={styles.actionText}>Lembretes</Text>
          </TouchableOpacity>
        </View>

        {/* Coach AI CTA — right below Quick Actions */}
        <TouchableOpacity
          testID="coach-chat-cta"
          style={[styles.coachCta, { borderColor: theme.borderColor, backgroundColor: theme.bgCard }]}
          onPress={() => router.push('/coach-chat')}
          activeOpacity={0.85}
        >
          <View style={[styles.coachIcon, { backgroundColor: theme.accent }]}>
            <Ionicons name="sparkles" size={20} color="#000" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.coachTitle}>Coach AI</Text>
            <Text style={styles.coachSub}>Pergunte qualquer coisa sobre seu treino</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#71717A" />
        </TouchableOpacity>

        {/* Nutrition (2nd element on Dashboard) */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Nutrição Hoje</Text>
          <View style={styles.nutritionRow}>
            <ProgressRing
              size={92}
              strokeWidth={8}
              progress={calorieProgress}
              color={calorieProgress >= 1 ? '#22C55E' : '#FFD400'}
              centerLabel={String(Math.round(data?.today_calories || 0))}
              centerSubLabel="KCAL"
            />
            <View style={{ flex: 1, marginLeft: 16, justifyContent: 'center', gap: 10 }}>
              <View>
                <Text style={styles.nutritionMicroLabel}>META DIÁRIA</Text>
                <AnimatedNumber
                  value={data?.nutrition_goals?.calories || 2000}
                  style={styles.nutritionMicroValue}
                  suffix=" kcal"
                />
              </View>
              <View>
                <Text style={styles.nutritionMicroLabel}>PROTEÍNA</Text>
                <AnimatedNumber
                  value={data?.today_protein || 0}
                  style={styles.nutritionMicroValue}
                  suffix={`g / ${Math.round(data?.nutrition_goals?.protein || 0)}g`}
                />
              </View>
            </View>
          </View>
        </View>

        {/* Today's Training (fed by Calendário) */}
        <TodaysTraining />

        {/* Wearable / Health Connect — passos, calorias, FC, sono, HRV */}
        <HealthConnectCard />

        {/* Plateau Detector (Pro feature) */}
        <PlateauAlert />

        {/* Training Pulse: Weekly streak + Recovery + Calendar heatmap */}
        <TrainingPulse />

        {/* Level */}
        <View style={styles.card}>
          <View style={styles.levelHeader}>
            <Text style={styles.levelName}>{data?.level_name || 'Novato'}</Text>
            <Text style={styles.levelNumber}>Nível {data?.level || 1}</Text>
          </View>
          <View style={styles.barBg}><View style={[styles.barFill, { width: `${xpProgress * 100}%`, backgroundColor: theme.accent }]} /></View>
          <Text style={styles.xpText}>{data?.xp || 0} / {data?.xp_to_next_level || 500} XP</Text>
        </View>

        {/* Stats */}
        <View style={styles.statsGrid}>
          <View style={[styles.statCard, cardTheme]}><Ionicons name="barbell-outline" size={22} color="#FFF" /><Text style={styles.statValue}>{data?.workouts_this_week || 0}</Text><Text style={styles.statLabel}>Treinos</Text></View>
          <View style={[styles.statCard, cardTheme]}><Ionicons name="trending-up-outline" size={22} color="#FFF" /><Text style={styles.statValue}>{data?.total_volume_week ? `${Math.round(data.total_volume_week)}` : '0'}kg</Text><Text style={styles.statLabel}>Volume</Text></View>
        </View>

        {/* Water Intake */}
        <View style={styles.card}>
          <View style={styles.waterHeader}>
            <Text style={styles.sectionTitle}>Água</Text>
            <Text style={styles.waterCount}>{waterCups}/7 copos</Text>
          </View>
          <View style={styles.waterGrid}>
            {Array.from({ length: 7 }, (_, i) => (
              <TouchableOpacity key={i} testID={`water-cup-${i}`} onPress={() => toggleWaterCup(i)} style={[styles.waterCup, i < waterCups && styles.waterCupFilled]}>
                <Ionicons name={i < waterCups ? 'water' : 'water-outline'} size={18} color={i < waterCups ? '#FFFFFF' : '#71717A'} />
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Supplements */}
        <View style={styles.card}>
          <View style={styles.suppHeader}>
            <Text style={styles.sectionTitle}>Suplementos</Text>
            <TouchableOpacity testID="add-supplement-btn" onPress={() => setShowAddSupplement(true)}>
              <Ionicons name="add-circle-outline" size={22} color="#FFF" />
            </TouchableOpacity>
          </View>
          {supplements.length === 0 ? (
            <Text style={styles.emptyText}>Nenhum suplemento cadastrado</Text>
          ) : (
            <View style={styles.suppGrid}>
              {supplements.map((supp) => {
                const taken = takenSupplements.includes(supp.supplement_id);
                return (
                  <TouchableOpacity key={supp.supplement_id} testID={`supp-${supp.supplement_id}`} style={[styles.suppPill, taken && styles.suppPillTaken]} onPress={() => toggleSupplement(supp.supplement_id)} onLongPress={() => Alert.alert('Excluir?', `Remover ${supp.name}?`, [{ text: 'Cancelar' }, { text: 'Excluir', style: 'destructive', onPress: () => deleteSupplement(supp.supplement_id) }])}>
                    <Ionicons name={taken ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={taken ? '#000' : '#71717A'} />
                    <View>
                      <Text style={[styles.suppName, taken && styles.suppNameTaken]}>{supp.name}</Text>
                      <Text style={[styles.suppDose, taken && styles.suppDoseTaken]}>{supp.quantity} {supp.unit}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

        {/* Active Goals Card — always visible, last element */}
        <ActiveGoalsCard />
      </ScrollView>

      {/* Measurement Modal */}
      <Modal visible={showMeasurement} animationType="slide" presentationStyle="pageSheet">
        <SafeScreen includeBottom>
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={() => setShowMeasurement(false)}><Ionicons name="close" size={24} color="#FFF" /></TouchableOpacity>
            <Text style={styles.modalTitle}>Registrar Medidas</Text>
            <TouchableOpacity testID="save-measurement-btn" onPress={saveMeasurement}><Text style={styles.saveBtn}>Salvar</Text></TouchableOpacity>
          </View>
          <ScrollView style={styles.modalBody}>
            <Text style={styles.inputLabel}>Peso (kg)</Text>
            <TextInput style={styles.input} placeholder="Ex: 75.5" placeholderTextColor="#71717A" keyboardType="decimal-pad" value={weight} onChangeText={setWeight} />
            <Text style={styles.inputLabel}>Gordura Corporal (%)</Text>
            <TextInput style={styles.input} placeholder="Ex: 15.3" placeholderTextColor="#71717A" keyboardType="decimal-pad" value={bodyFat} onChangeText={setBodyFat} />
            <Text style={styles.inputLabel}>Massa Muscular (kg)</Text>
            <TextInput style={styles.input} placeholder="Ex: 35.2" placeholderTextColor="#71717A" keyboardType="decimal-pad" value={muscle} onChangeText={setMuscle} />
            <Text style={[styles.inputLabel, { marginTop: 20, fontSize: 14, color: '#FFF' }]}>Medidas Musculares (cm)</Text>
            {!user?.is_pro && (
              <TouchableOpacity onPress={() => { setShowMeasurement(false); router.push('/paywall'); }} style={styles.proLockBox} activeOpacity={0.85}>
                <Ionicons name="lock-closed" size={16} color="#000" />
                <Text style={styles.proLockText}>Disponível no Pro</Text>
                <View style={{ flex: 1 }} />
                <Text style={styles.proLockCta}>Desbloquear</Text>
              </TouchableOpacity>
            )}
            <View style={!user?.is_pro && { opacity: 0.4 }} pointerEvents={!user?.is_pro ? 'none' : 'auto'}>
            <Text style={styles.inputLabel}>Bíceps</Text>
            <TextInput style={styles.input} placeholder="Ex: 35.5" placeholderTextColor="#71717A" keyboardType="decimal-pad" value={biceps} onChangeText={setBiceps} editable={!!user?.is_pro} />
            <Text style={styles.inputLabel}>Peito</Text>
            <TextInput style={styles.input} placeholder="Ex: 100.5" placeholderTextColor="#71717A" keyboardType="decimal-pad" value={chest} onChangeText={setChest} editable={!!user?.is_pro} />
            <Text style={styles.inputLabel}>Ombros</Text>
            <TextInput style={styles.input} placeholder="Ex: 115.5" placeholderTextColor="#71717A" keyboardType="decimal-pad" value={shoulders} onChangeText={setShoulders} editable={!!user?.is_pro} />
            <Text style={styles.inputLabel}>Cintura</Text>
            <TextInput style={styles.input} placeholder="Ex: 80.5" placeholderTextColor="#71717A" keyboardType="decimal-pad" value={waist} onChangeText={setWaist} editable={!!user?.is_pro} />
            <Text style={styles.inputLabel}>Coxas</Text>
            <TextInput style={styles.input} placeholder="Ex: 60.5" placeholderTextColor="#71717A" keyboardType="decimal-pad" value={thighs} onChangeText={setThighs} editable={!!user?.is_pro} />
            <Text style={styles.inputLabel}>Panturrilha</Text>
            <TextInput style={styles.input} placeholder="Ex: 38.5" placeholderTextColor="#71717A" keyboardType="decimal-pad" value={calves} onChangeText={setCalves} editable={!!user?.is_pro} />
            </View>
            <View style={{ height: 40 }} />
          </ScrollView>
        </SafeScreen>
      </Modal>

      {/* Add Supplement Modal */}
      <Modal visible={showAddSupplement} animationType="slide" transparent>
        <View style={styles.overlayModal}>
          <View style={styles.overlayCard}>
            <Text style={styles.overlayTitle}>Novo Suplemento</Text>
            <TextInput testID="supp-name-input" style={styles.input} placeholder="Nome (ex: Creatina)" placeholderTextColor="#71717A" value={suppName} onChangeText={setSuppName} />
            <TextInput style={styles.input} placeholder="Quantidade (ex: 5)" placeholderTextColor="#71717A" keyboardType="numeric" value={suppQty} onChangeText={setSuppQty} />
            <View style={styles.unitRow}>
              {['capsules', 'grams', 'scoops'].map((u) => (
                <TouchableOpacity key={u} style={[styles.unitPill, suppUnit === u && styles.unitPillActive]} onPress={() => setSuppUnit(u)}>
                  <Text style={[styles.unitText, suppUnit === u && styles.unitTextActive]}>{u === 'capsules' ? 'Cápsulas' : u === 'grams' ? 'Gramas' : 'Scoops'}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.overlayActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowAddSupplement(false)}><Text style={styles.cancelText}>Cancelar</Text></TouchableOpacity>
              <TouchableOpacity testID="save-supp-btn" style={styles.confirmBtn} onPress={addSupplement}><Text style={styles.confirmText}>Adicionar</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 100 },
  // Coach AI CTA
  coachCta: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, marginVertical: 8, borderWidth: 1, borderRadius: 14 },
  coachIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  coachTitle: { color: '#FFF', fontSize: 14, fontWeight: '900', letterSpacing: -0.2 },
  coachSub: { color: '#A1A1AA', fontSize: 11, fontWeight: '600', marginTop: 2 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  avatar: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: '#27272A' },
  avatarPlaceholder: { backgroundColor: '#18181B', alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: '#FFF', fontSize: 17, fontWeight: '900' },
  // Nutrition with ring
  nutritionRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  nutritionMicroLabel: { color: '#71717A', fontSize: 9, fontWeight: '900', letterSpacing: 0.5, textTransform: 'uppercase' },
  nutritionMicroValue: { color: '#FFF', fontSize: 14, fontWeight: '800', marginTop: 3 },
  greeting: { fontSize: 26, fontWeight: '900', color: '#FFF', letterSpacing: -0.5 },
  subGreeting: { fontSize: 13, color: '#A1A1AA', marginTop: 4 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerIcon: { padding: 6 },
  streakBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#121212', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1, borderColor: '#27272A' },
  streakIcon: { fontSize: 14 },
  streakText: { fontSize: 14, fontWeight: '700', color: '#FFF', marginLeft: 4 },
  card: { backgroundColor: '#0A0A0A', borderRadius: 14, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: '#27272A' },
  levelHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  levelName: { fontSize: 16, fontWeight: '700', color: '#FFF' },
  levelNumber: { fontSize: 13, color: '#A1A1AA' },
  barBg: { height: 6, backgroundColor: '#27272A', borderRadius: 3, overflow: 'hidden' },
  barFill: { height: 6, backgroundColor: '#FFF', borderRadius: 3 },
  xpText: { fontSize: 11, color: '#71717A', marginTop: 6, textAlign: 'right' },
  statsGrid: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  statCard: { flex: 1, backgroundColor: '#0A0A0A', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#27272A', alignItems: 'center', gap: 4 },
  statValue: { fontSize: 20, fontWeight: '800', color: '#FFF' },
  statLabel: { fontSize: 9, color: '#71717A', textTransform: 'uppercase', letterSpacing: 0.5 },
  // Water
  waterHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  waterCount: { fontSize: 13, color: '#71717A', fontWeight: '600' },
  waterGrid: { flexDirection: 'row', gap: 5, justifyContent: 'space-between' },
  waterCup: { flex: 1, aspectRatio: 1, maxWidth: 44, borderRadius: 8, borderWidth: 1, borderColor: '#27272A', alignItems: 'center', justifyContent: 'center', backgroundColor: '#121212' },
  waterCupFilled: { backgroundColor: '#2563EB', borderColor: '#2563EB' },
  // Supplements
  suppHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  suppGrid: { gap: 6 },
  suppPill: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#121212', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: '#27272A' },
  suppPillTaken: { backgroundColor: '#0F2A1B', borderColor: '#10B981' },
  suppName: { fontSize: 13, fontWeight: '600', color: '#FFF' },
  suppNameTaken: { color: '#10B981' },
  suppDose: { fontSize: 10, color: '#71717A' },
  suppDoseTaken: { color: '#6EE7B7' },
  emptyText: { fontSize: 12, color: '#71717A', textAlign: 'center', paddingVertical: 8 },
  // Nutrition
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#FFF', marginBottom: 12 },
  macroRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  macroItem: { alignItems: 'center' },
  macroValue: { fontSize: 20, fontWeight: '800', color: '#FFF' },
  macroLabel: { fontSize: 11, color: '#71717A', marginTop: 2 },
  // Actions
  actionsGrid: { flexDirection: 'row', gap: 10 },
  actionsGridTop: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  actionCard: { flex: 1, backgroundColor: '#0A0A0A', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: '#27272A', alignItems: 'center', gap: 6 },
  actionText: { fontSize: 10, color: '#A1A1AA', textAlign: 'center', fontWeight: '600' },
  // Modals
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#27272A' },
  modalTitle: { fontSize: 16, fontWeight: '700', color: '#FFF' },
  saveBtn: { fontSize: 14, fontWeight: '700', color: '#22C55E' },
  modalBody: { padding: 24 },
  inputLabel: { fontSize: 12, color: '#A1A1AA', fontWeight: '600', marginBottom: 4, marginTop: 12 },
  input: { backgroundColor: '#121212', borderRadius: 10, padding: 12, fontSize: 15, color: '#FFF', borderWidth: 1, borderColor: '#27272A', marginBottom: 8 },
  proLockBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFFFFF', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, marginTop: 8 },
  proLockText: { fontSize: 13, fontWeight: '800', color: '#000000' },
  proLockCta: { fontSize: 12, fontWeight: '900', color: '#000000', backgroundColor: '#FFD400', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  // Supplement modal
  overlayModal: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', padding: 24 },
  overlayCard: { backgroundColor: '#0A0A0A', borderRadius: 16, padding: 24, borderWidth: 1, borderColor: '#27272A' },
  overlayTitle: { fontSize: 18, fontWeight: '700', color: '#FFF', marginBottom: 16 },
  unitRow: { flexDirection: 'row', gap: 8, marginVertical: 8 },
  unitPill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: '#27272A' },
  unitPillActive: { backgroundColor: '#FFF', borderColor: '#FFF' },
  unitText: { fontSize: 12, color: '#A1A1AA', fontWeight: '600' },
  unitTextActive: { color: '#000' },
  overlayActions: { flexDirection: 'row', gap: 8, marginTop: 16 },
  cancelBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center', backgroundColor: '#27272A' },
  cancelText: { color: '#FFF', fontWeight: '600' },
  confirmBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center', backgroundColor: '#FFF' },
  confirmText: { color: '#000', fontWeight: '700' },
});
