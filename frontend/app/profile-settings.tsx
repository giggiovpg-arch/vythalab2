import { View, Text, StyleSheet, ScrollView,  TouchableOpacity, RefreshControl, Alert, TextInput, Modal } from 'react-native';
import SafeScreen from '../components/SafeScreen';
import MacroCalculator from '../components/MacroCalculator';
import LeanMassCalculator from '../components/LeanMassCalculator';
import { useTheme as useThemeCtx } from '../context/ThemeContext';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'expo-router';
import { useAuth } from '../context/AuthContext';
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
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [showGoals, setShowGoals] = useState(false);
  const [showCalc, setShowCalc] = useState(false);
  const [showLBM, setShowLBM] = useState(false);
  const { theme } = useThemeCtx();
  const cardTheme = { backgroundColor: theme.bgCard, borderColor: theme.borderColor };
  const [goalCal, setGoalCal] = useState('');
  const [goalProt, setGoalProt] = useState('');
  const [goalCarbs, setGoalCarbs] = useState('');
  const [goalFat, setGoalFat] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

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

  const openDeleteModal = () => {
    setDeleteConfirmText('');
    setShowDeleteModal(true);
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'EXCLUIR') {
      Alert.alert('Confirmação inválida', 'Digite EXCLUIR exatamente para confirmar.');
      return;
    }
    setDeleting(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/auth/delete-account`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (res.ok) {
        await AsyncStorage.removeItem('session_token');
        setShowDeleteModal(false);
        Alert.alert(
          'Conta excluída',
          'Todos os seus dados foram removidos permanentemente.',
          [{ text: 'OK', onPress: () => { logout(); router.replace('/'); } }]
        );
      } else {
        const j = await res.json().catch(() => ({}));
        Alert.alert('Erro', j.detail || 'Falha ao excluir a conta. Tente novamente.');
      }
    } catch (e) {
      Alert.alert('Erro', 'Falha na conexão. Verifique sua internet e tente novamente.');
    }
    setDeleting(false);
  };

  const openGoalsEditor = () => {
    setGoalCal(String(profile?.nutrition_goals?.calories || 2000));
    setGoalProt(String(profile?.nutrition_goals?.protein || 150));
    setGoalCarbs(String(profile?.nutrition_goals?.carbs || 250));
    setGoalFat(String(profile?.nutrition_goals?.fat || 70));
    setShowGoals(true);
  };

  const saveGoals = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/nutrition/goals`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ calories: parseFloat(goalCal) || 2000, protein: parseFloat(goalProt) || 150, carbs: parseFloat(goalCarbs) || 250, fat: parseFloat(goalFat) || 70 }),
      });
      setShowGoals(false);
      fetchProfile();
      Alert.alert('Salvo!', 'Metas nutricionais atualizadas');
    } catch (e) { Alert.alert('Erro', 'Falha ao salvar'); }
  };

  const levelNames = ['Novato', 'Iniciante', 'Regular', 'Intermediário', 'Avançado', 'Elite', 'Mestre', 'Lendário', 'Imortal', 'Divino'];
  const levelName = levelNames[Math.min((profile?.level || 1) - 1, levelNames.length - 1)];

  return (
    <SafeScreen includeBottom>
      <View style={styles.headerBar}>
        <TouchableOpacity testID="profile-back-btn" onPress={() => router.back()} style={styles.headerBtn}>
          <Ionicons name="chevron-back" size={24} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Perfil</Text>
        <View style={styles.headerBtn} />
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}>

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
          <TouchableOpacity
            testID="profile-prs-stat"
            style={styles.statItem}
            onPress={() => router.push('/records')}
            activeOpacity={0.7}
          >
            <Ionicons name="trophy" size={20} color="#FFD400" />
            <Text style={styles.statValue}>{profile?.total_prs || 0}</Text>
            <Text style={styles.statLabel}>PRs</Text>
          </TouchableOpacity>
          <View style={styles.statItem}>
            <Ionicons name="medal" size={20} color="#FFFFFF" />
            <Text style={styles.statValue}>{profile?.achievements_count || 0}</Text>
            <Text style={styles.statLabel}>Conquistas</Text>
          </View>
        </View>

        {/* My Records (FREE feature) — quick access to records page */}
        <TouchableOpacity
          testID="open-records-btn"
          style={styles.recordsCard}
          activeOpacity={0.85}
          onPress={() => router.push('/records')}
        >
          <View style={styles.recordsIconBox}>
            <Ionicons name="trophy" size={20} color="#000" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.recordsTitle}>Meus Recordes</Text>
            <Text style={styles.recordsSub}>
              {profile?.total_prs ? `${profile.total_prs} ${profile.total_prs === 1 ? 'PR registrado' : 'PRs registrados'}` : 'Bata seu primeiro PR'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#000" />
        </TouchableOpacity>

        {/* Macro Calculator (visible to all, Pro-only to use) */}
        <TouchableOpacity
          testID="open-calculator-btn"
          style={[styles.calcCard, cardTheme]}
          activeOpacity={0.85}
          onPress={() => {
            if (!user?.is_pro) {
              router.push('/paywall');
              return;
            }
            setShowCalc(true);
          }}
        >
          <View style={styles.calcIconBox}>
            <Ionicons name="calculator" size={20} color="#FFF" />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.calcTitleRow}>
              <Text style={styles.calcTitle}>Calculadora de Macros</Text>
              {!user?.is_pro && (
                <View style={styles.proPill}>
                  <Ionicons name="lock-closed" size={9} color="#000" />
                  <Text style={styles.proPillText}>PRO</Text>
                </View>
              )}
            </View>
            <Text style={styles.calcSub}>
              {user?.is_pro
                ? 'Calcule calorias e macros (Katch-McArdle)'
                : 'Disponível no VythaLab Pro'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#71717A" />
        </TouchableOpacity>

        {/* Meal Planner (Pro) */}
        <TouchableOpacity
          testID="meal-planner-link"
          style={[styles.calcRow, cardTheme]}
          onPress={() => {
            if (!user?.is_pro) { router.push('/paywall'); return; }
            router.push('/meal-planner');
          }}
        >
          <View style={styles.calcIconBox}>
            <Ionicons name="calendar" size={20} color="#FFF" />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.calcTitleRow}>
              <Text style={styles.calcTitle}>Planejador Semanal</Text>
              {!user?.is_pro && (
                <View style={styles.proPill}>
                  <Ionicons name="lock-closed" size={9} color="#000" />
                  <Text style={styles.proPillText}>PRO</Text>
                </View>
              )}
            </View>
            <Text style={styles.calcSub}>
              {user?.is_pro ? 'Planeje refeições e gere lista de compras' : 'Disponível no VythaLab Pro'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#71717A" />
        </TouchableOpacity>

        {/* Lean Body Mass + TDEE Calculator (Katch-McArdle) — PRO */}
        <TouchableOpacity
          testID="open-lbm-calc-btn"
          style={[styles.calcRow, cardTheme]}
          onPress={() => {
            if (!user?.is_pro) { router.push('/paywall'); return; }
            setShowLBM(true);
          }}
          activeOpacity={0.85}
        >
          <View style={styles.calcIconBox}>
            <Ionicons name="fitness" size={20} color="#FFF" />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.calcTitleRow}>
              <Text style={styles.calcTitle}>Massa Magra & TDEE</Text>
              {!user?.is_pro && (
                <View style={styles.proPill}>
                  <Ionicons name="lock-closed" size={9} color="#000" />
                  <Text style={styles.proPillText}>PRO</Text>
                </View>
              )}
            </View>
            <Text style={styles.calcSub}>
              {user?.is_pro ? 'Fórmula Katch-McArdle (mais precisa)' : 'Disponível no VythaLab Pro'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#71717A" />
        </TouchableOpacity>

        {/* Insights Section */}
        <Text style={[styles.sectionTitle, { marginTop: 20, marginBottom: 12 }]}>Insights & Coach</Text>

        {/* Weekly Summary — FREE */}
        <TouchableOpacity
          testID="weekly-summary-link"
          style={[styles.calcRow, cardTheme]}
          onPress={() => router.push('/weekly-summary')}
          activeOpacity={0.85}
        >
          <View style={[styles.calcIconBox, { backgroundColor: '#1a1a0a' }]}>
            <Ionicons name="stats-chart" size={20} color="#FBBF24" />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.calcTitleRow}>
              <Text style={styles.calcTitle}>Resumo Semanal</Text>
            </View>
            <Text style={styles.calcSub}>Compare semanas, PRs e compartilhe</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#71717A" />
        </TouchableOpacity>

        {/* TDEE Auto-Recalc — PRO */}
        <TouchableOpacity
          testID="tdee-recalc-link"
          style={[styles.calcRow, cardTheme]}
          onPress={() => {
            if (!user?.is_pro) { router.push('/paywall'); return; }
            router.push('/tdee-recalc');
          }}
          activeOpacity={0.85}
        >
          <View style={[styles.calcIconBox, { backgroundColor: '#0c1f2e' }]}>
            <Ionicons name="trending-up" size={20} color="#3B82F6" />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.calcTitleRow}>
              <Text style={styles.calcTitle}>TDEE Auto-Recalcular</Text>
              {!user?.is_pro && (
                <View style={styles.proPill}>
                  <Ionicons name="lock-closed" size={9} color="#000" />
                  <Text style={styles.proPillText}>PRO</Text>
                </View>
              )}
            </View>
            <Text style={styles.calcSub}>
              {user?.is_pro ? 'IA recalcula calorias com base no seu progresso real' : 'Disponível no VythaLab Pro'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#71717A" />
        </TouchableOpacity>

        {/* Macros Coach — PRO */}
        <TouchableOpacity
          testID="macros-coach-link"
          style={[styles.calcRow, cardTheme]}
          onPress={() => {
            if (!user?.is_pro) { router.push('/paywall'); return; }
            router.push('/macros-coach');
          }}
          activeOpacity={0.85}
        >
          <View style={[styles.calcIconBox, { backgroundColor: '#1a0e2e' }]}>
            <Ionicons name="sparkles" size={20} color="#A855F7" />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.calcTitleRow}>
              <Text style={styles.calcTitle}>Coach AI · Nutrição</Text>
              {!user?.is_pro && (
                <View style={styles.proPill}>
                  <Ionicons name="lock-closed" size={9} color="#000" />
                  <Text style={styles.proPillText}>PRO</Text>
                </View>
              )}
            </View>
            <Text style={styles.calcSub}>
              {user?.is_pro ? 'GPT-5.2 analisa sua semana e sugere ajustes' : 'Disponível no VythaLab Pro'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#71717A" />
        </TouchableOpacity>

        {/* Weekly Goals — FREE (limit 1) / PRO (unlimited) */}
        <TouchableOpacity
          testID="weekly-goals-link"
          style={[styles.calcRow, cardTheme]}
          onPress={() => router.push('/weekly-goals')}
          activeOpacity={0.85}
        >
          <View style={[styles.calcIconBox, { backgroundColor: '#0a1f1a' }]}>
            <Ionicons name="flag" size={20} color="#10B981" />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.calcTitleRow}>
              <Text style={styles.calcTitle}>Minhas Metas</Text>
              {!user?.is_pro && (
                <View style={styles.freeLimitPill}><Text style={styles.freeLimitText}>1 ativa</Text></View>
              )}
            </View>
            <Text style={styles.calcSub}>{user?.is_pro ? 'Metas ilimitadas, sem prazo' : 'Free: 1 meta ativa · Pro: ilimitadas'}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#71717A" />
        </TouchableOpacity>

        {/* Training Time Analysis — FREE */}
        <TouchableOpacity
          testID="training-time-link"
          style={[styles.calcRow, cardTheme]}
          onPress={() => router.push('/training-time')}
          activeOpacity={0.85}
        >
          <View style={[styles.calcIconBox, { backgroundColor: '#1a1a0a' }]}>
            <Ionicons name="time" size={20} color="#FBBF24" />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.calcTitleRow}>
              <Text style={styles.calcTitle}>Análise de Horário</Text>
              <View style={styles.freePill}><Text style={styles.freePillText}>GRÁTIS</Text></View>
            </View>
            <Text style={styles.calcSub}>Descubra seu melhor horário para treinar</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#71717A" />
        </TouchableOpacity>

        {/* Theme color picker — PRO themes */}
        <TouchableOpacity
          testID="theme-settings-link"
          style={[styles.calcRow, cardTheme]}
          onPress={() => router.push('/theme-settings')}
          activeOpacity={0.85}
        >
          <View style={[styles.calcIconBox, { backgroundColor: '#1a0e2e' }]}>
            <Ionicons name="color-palette" size={20} color="#A855F7" />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.calcTitleRow}>
              <Text style={styles.calcTitle}>Tema de Cores</Text>
              {!user?.is_pro && (
                <View style={styles.proPill}>
                  <Ionicons name="lock-closed" size={9} color="#000" />
                  <Text style={styles.proPillText}>7 PRO</Text>
                </View>
              )}
            </View>
            <Text style={styles.calcSub}>{user?.is_pro ? 'Personalize cores do app' : '1 grátis · 7 temas Pro'}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#71717A" />
        </TouchableOpacity>

        <View style={styles.section}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={styles.sectionTitle}>Metas Nutricionais</Text>
            <TouchableOpacity testID="edit-goals-btn" onPress={openGoalsEditor}>
              <Ionicons name="pencil-outline" size={18} color="#A1A1AA" />
            </TouchableOpacity>
          </View>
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

        {/* Subscription card */}
        <TouchableOpacity
          testID="subscription-btn"
          style={[styles.subCard, user?.is_pro && styles.subCardPro]}
          onPress={() => router.push('/paywall')}
          activeOpacity={0.85}
        >
          <View style={styles.subIconBox}>
            <Ionicons name="flash" size={20} color={user?.is_pro ? '#FFFFFF' : '#000000'} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.subTitle, user?.is_pro && { color: '#000000' }]}>
              {user?.is_pro ? 'VythaLab Pro Ativo' : 'Faça upgrade para Pro'}
            </Text>
            <Text style={[styles.subSub, user?.is_pro && { color: '#52525B' }]}>
              {user?.is_pro
                ? `Renovação: ${user?.pro_expiry_date ? new Date(user.pro_expiry_date).toLocaleDateString('pt-BR') : '—'}`
                : 'IA ilimitada, gráficos completos e mais'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={user?.is_pro ? '#000000' : '#FFFFFF'} />
        </TouchableOpacity>

        {/* Privacy Policy Link */}
        <TouchableOpacity
          testID="privacy-link"
          style={styles.privacyRow}
          onPress={() => router.push('/privacy')}
        >
          <Ionicons name="shield-checkmark-outline" size={18} color="#A1A1AA" />
          <Text style={styles.privacyRowText}>Política de Privacidade</Text>
          <Ionicons name="chevron-forward" size={16} color="#71717A" style={{ marginLeft: 'auto' }} />
        </TouchableOpacity>

        {/* Terms of Use Link */}
        <TouchableOpacity
          testID="terms-link"
          style={styles.privacyRow}
          onPress={() => router.push('/terms')}
        >
          <Ionicons name="document-text-outline" size={18} color="#A1A1AA" />
          <Text style={styles.privacyRowText}>Termos de Uso</Text>
          <Ionicons name="chevron-forward" size={16} color="#71717A" style={{ marginLeft: 'auto' }} />
        </TouchableOpacity>

        {/* Logout */}
        <TouchableOpacity testID="logout-btn" style={styles.logoutBtn} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={20} color="#EF4444" />
          <Text style={styles.logoutText}>Sair da Conta</Text>
        </TouchableOpacity>

        {/* Delete Account */}
        <TouchableOpacity testID="delete-account-btn" style={styles.deleteAccountBtn} onPress={openDeleteModal}>
          <Ionicons name="trash-outline" size={18} color="#EF4444" />
          <Text style={styles.deleteAccountText}>Excluir Conta</Text>
        </TouchableOpacity>
        <Text style={styles.deleteAccountHint}>
          Remove permanentemente seus dados (treinos, refeições, recordes, etc.). Ação irreversível.
        </Text>
      </ScrollView>

      {/* Delete Account Confirmation Modal */}
      <Modal visible={showDeleteModal} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.deleteIconBox}>
              <Ionicons name="warning" size={32} color="#EF4444" />
            </View>
            <Text style={styles.deleteModalTitle}>Excluir conta permanentemente?</Text>
            <Text style={styles.deleteModalBody}>
              Isso apagará TODOS os seus dados:{'\n'}
              • Treinos e sessões{'\n'}
              • Refeições e nutrição{'\n'}
              • Recordes pessoais (PRs){'\n'}
              • Medidas corporais{'\n'}
              • Lembretes e configurações{'\n\n'}
              Esta ação é IRREVERSÍVEL. Para confirmar, digite "EXCLUIR" abaixo:
            </Text>
            <TextInput
              testID="delete-confirm-input"
              style={styles.deleteConfirmInput}
              placeholder="Digite EXCLUIR"
              placeholderTextColor="#52525B"
              value={deleteConfirmText}
              onChangeText={setDeleteConfirmText}
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!deleting}
            />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: '#27272A' }]}
                onPress={() => { setShowDeleteModal(false); setDeleteConfirmText(''); }}
                disabled={deleting}
              >
                <Text style={{ color: '#FFF', fontWeight: '600' }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="confirm-delete-account-btn"
                style={[
                  styles.modalBtn,
                  { backgroundColor: '#EF4444' },
                  (deleteConfirmText.trim().toUpperCase() !== 'EXCLUIR' || deleting) && { opacity: 0.4 },
                ]}
                onPress={handleDeleteAccount}
                disabled={deleteConfirmText.trim().toUpperCase() !== 'EXCLUIR' || deleting}
              >
                <Text style={{ color: '#FFF', fontWeight: '700' }}>
                  {deleting ? 'Excluindo...' : 'Excluir'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Edit Goals Modal */}
      <Modal visible={showGoals} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalCardTitle}>Editar Metas</Text>
            <Text style={styles.fieldLabel}>Calorias (kcal)</Text>
            <TextInput style={styles.fieldInput} keyboardType="numeric" value={goalCal} onChangeText={setGoalCal} />
            <Text style={styles.fieldLabel}>Proteína (g)</Text>
            <TextInput style={styles.fieldInput} keyboardType="numeric" value={goalProt} onChangeText={setGoalProt} />
            <Text style={styles.fieldLabel}>Carboidratos (g)</Text>
            <TextInput style={styles.fieldInput} keyboardType="numeric" value={goalCarbs} onChangeText={setGoalCarbs} />
            <Text style={styles.fieldLabel}>Gordura (g)</Text>
            <TextInput style={styles.fieldInput} keyboardType="numeric" value={goalFat} onChangeText={setGoalFat} />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#27272A' }]} onPress={() => setShowGoals(false)}>
                <Text style={{ color: '#FFF', fontWeight: '600' }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="save-goals-btn" style={[styles.modalBtn, { backgroundColor: '#FFF' }]} onPress={saveGoals}>
                <Text style={{ color: '#000', fontWeight: '700' }}>Salvar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Macro Calculator (Pro feature) */}
      <MacroCalculator
        visible={showCalc}
        onClose={() => setShowCalc(false)}
        onSaved={fetchProfile}
      />

      {/* Lean Body Mass Calculator (Free, Katch-McArdle) */}
      <LeanMassCalculator
        visible={showLBM}
        onClose={() => setShowLBM(false)}
      />
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  scroll: { flex: 1 },
  scrollContent: { padding: 24, paddingTop: 16, paddingBottom: 100 },
  headerBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#27272A', backgroundColor: '#000000' },
  headerBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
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
  subCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#0A0A0A', borderRadius: 14, padding: 14, marginTop: 16, borderWidth: 1, borderColor: '#FFFFFF' },
  subCardPro: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  subIconBox: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#FFFFFF', justifyContent: 'center', alignItems: 'center' },
  subTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  subSub: { color: '#A1A1AA', fontSize: 12, marginTop: 2 },
  logoutText: { fontSize: 14, fontWeight: '600', color: '#EF4444' },
  privacyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A', marginTop: 12 },
  privacyRowText: { fontSize: 14, fontWeight: '600', color: '#E4E4E7' },
  deleteAccountBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderRadius: 12, borderWidth: 1, borderColor: '#3F1212', backgroundColor: '#1A0808', marginTop: 12 },
  deleteAccountText: { fontSize: 14, fontWeight: '700', color: '#EF4444' },
  deleteAccountHint: { fontSize: 11, color: '#71717A', textAlign: 'center', marginTop: 8, paddingHorizontal: 12, lineHeight: 16 },
  deleteIconBox: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#1A0808', borderWidth: 1, borderColor: '#3F1212', justifyContent: 'center', alignItems: 'center', alignSelf: 'center', marginBottom: 12 },
  deleteModalTitle: { fontSize: 18, fontWeight: '800', color: '#FFF', textAlign: 'center', marginBottom: 12 },
  deleteModalBody: { fontSize: 13, color: '#A1A1AA', lineHeight: 20, marginBottom: 16 },
  deleteConfirmInput: { backgroundColor: '#0A0A0A', borderRadius: 10, padding: 12, color: '#FFF', fontSize: 16, fontWeight: '700', borderWidth: 1, borderColor: '#27272A', textAlign: 'center', letterSpacing: 1 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalCard: { backgroundColor: '#0A0A0A', borderRadius: 16, padding: 24, width: '100%', borderWidth: 1, borderColor: '#27272A' },
  modalCardTitle: { fontSize: 18, fontWeight: '700', color: '#FFF', marginBottom: 16 },
  fieldLabel: { fontSize: 12, color: '#71717A', marginTop: 10, marginBottom: 4 },
  fieldInput: { backgroundColor: '#121212', borderRadius: 8, padding: 12, color: '#FFF', fontSize: 16, borderWidth: 1, borderColor: '#27272A' },
  modalBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  // Macro calculator card
  calcCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#0A0A0A', borderRadius: 14, padding: 14, marginBottom: 16, borderWidth: 1, borderColor: '#27272A' },
  calcRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#0A0A0A', borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: '#27272A' },
  calcIconBox: { width: 40, height: 40, borderRadius: 10, backgroundColor: '#18181B', alignItems: 'center', justifyContent: 'center' },
  calcTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  calcTitle: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  calcSub: { color: '#71717A', fontSize: 11, marginTop: 2 },
  proPill: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#FFD400', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  proPillText: { color: '#000', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  freePill: { backgroundColor: '#10B981', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  freePillText: { color: '#000', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  freeLimitPill: { backgroundColor: 'rgba(16,185,129,0.15)', borderColor: 'rgba(16,185,129,0.4)', borderWidth: 1, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  freeLimitText: { color: '#10B981', fontSize: 9, fontWeight: '900', letterSpacing: 0.3 },
  // Records access card
  recordsCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFD400', borderRadius: 14, padding: 14, marginBottom: 10 },
  recordsIconBox: { width: 40, height: 40, borderRadius: 10, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  recordsTitle: { color: '#000', fontSize: 14, fontWeight: '900' },
  recordsSub: { color: '#000', fontSize: 11, marginTop: 2, opacity: 0.7, fontWeight: '700' },
});
