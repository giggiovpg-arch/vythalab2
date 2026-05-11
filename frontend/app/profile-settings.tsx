/**
 * VythaLab — Profile screen.
 * Hero card · 4 stat tiles · PRs · quick Pro features · Nutrition goals ·
 * Pro upgrade hero · 4 expandable sections · Active goals · Logout / Delete.
 */
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl,
  Alert, TextInput, Modal, Image,
} from 'react-native';
import SafeScreen from '../components/SafeScreen';
import MacroCalculator from '../components/MacroCalculator';
import LeanMassCalculator from '../components/LeanMassCalculator';
import { useState, useEffect, useCallback } from 'react';
import { useRouter, type Href } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Switch } from 'react-native';
import { isAudioCoachEnabled, setAudioCoachEnabled, audioCoach } from '../lib/audioCoach';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

// ─── Types ──────────────────────────────────────────────
interface Profile {
  user_id: string;
  email: string;
  name: string;
  picture: string;
  streak: number;
  level: number;
  level_name?: string;
  xp: number;
  xp_to_next_level?: number;
  total_workouts: number;
  total_prs: number;
  achievements_count: number;
  nutrition_goals: { calories: number; protein: number; carbs: number; fat: number };
  today_calories?: number;
  today_protein?: number;
  today_carbs?: number;
  today_fat?: number;
  is_pro?: boolean;
  prs?: { exercise: string; value: string; subtitle: string }[];
}

// ─── Helper components ──────────────────────────────────
function StatTile({ icon, value, label, color }: { icon: keyof typeof Ionicons.glyphMap; value: string | number; label: string; color: string }) {
  return (
    <View style={s.statTile}>
      <View style={[s.statIconBg, { backgroundColor: `${color}1A` }]}>
        <Ionicons name={icon} size={18} color={color} />
      </View>
      <Text style={s.statVal}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

function MacroRing({ value, max, color, label, unit = '' }: { value: number; max: number; color: string; label: string; unit?: string }) {
  const pct = Math.min(1, Math.max(0, max > 0 ? value / max : 0));
  return (
    <View style={s.macroCol}>
      <View style={s.ringWrap}>
        <View style={[s.ringTrack, { borderColor: `${color}33` }]} />
        <LinearGradient
          colors={[color, color]}
          style={[s.ringFill, { borderColor: color, opacity: 0.4 + pct * 0.6 }]}
        />
        <View style={s.ringInner}>
          <Text style={s.ringValue}>{Math.round(value)}{unit && <Text style={s.ringUnit}>{unit}</Text>}</Text>
          <Text style={s.ringMax}>/ {max}{unit}</Text>
        </View>
      </View>
      <Text style={s.macroLabel}>{label}</Text>
    </View>
  );
}

function MenuRow({
  icon, color, label, badge, onPress, disabled, sub,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  label: string;
  badge?: 'PRO' | 'GRÁTIS' | string;
  onPress?: () => void;
  disabled?: boolean;
  sub?: string;
}) {
  return (
    <TouchableOpacity
      style={[s.menuRow, disabled && { opacity: 0.5 }]}
      activeOpacity={0.75}
      onPress={onPress}
      disabled={disabled}
    >
      <View style={[s.menuIcon, { backgroundColor: `${color}1A` }]}>
        <Ionicons name={icon} size={18} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.menuLabel}>{label}</Text>
        {sub ? <Text style={s.menuSub}>{sub}</Text> : null}
      </View>
      {badge === 'PRO' && (
        <View style={s.proBadge}>
          <Text style={s.proBadgeText}>PRO</Text>
        </View>
      )}
      {badge === 'GRÁTIS' && (
        <View style={s.freeBadge}>
          <Text style={s.freeBadgeText}>GRÁTIS</Text>
        </View>
      )}
      {badge && badge !== 'PRO' && badge !== 'GRÁTIS' && (
        <View style={[s.proBadge, { backgroundColor: '#FBBF24', borderColor: '#FBBF24' }]}>
          <Text style={[s.proBadgeText, { color: '#000' }]}>{badge}</Text>
        </View>
      )}
      <Ionicons name="chevron-forward" size={18} color="#3F3F46" />
    </TouchableOpacity>
  );
}

function CollapsibleSection({
  title, icon, color, expanded, onToggle, children,
}: {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  expanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <View style={s.sectionCard}>
      <TouchableOpacity style={s.sectionHeader} onPress={onToggle} activeOpacity={0.7}>
        <View style={[s.sectionIcon, { backgroundColor: `${color}1A` }]}>
          <Ionicons name={icon} size={20} color={color} />
        </View>
        <Text style={s.sectionTitle}>{title}</Text>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color="#71717A" />
      </TouchableOpacity>
      {expanded && <View style={{ marginTop: 8 }}>{children}</View>}
    </View>
  );
}

function GoalProgress({ label, current, target, unit, pct }: { label: string; current: number; target: number; unit: string; pct: number }) {
  const pctClamped = Math.min(1, Math.max(0, pct));
  return (
    <View style={s.goalItem}>
      <View style={s.goalRow}>
        <Text style={s.goalLabel}>{label}</Text>
        <Text style={s.goalValue}>{current}/{target}{unit}</Text>
      </View>
      <View style={s.goalTrack}>
        <LinearGradient
          colors={['#22D3EE', '#22E59A']}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
          style={[s.goalFill, { width: `${pctClamped * 100}%` }]}
        />
      </View>
      <Text style={s.goalPct}>{Math.round(pctClamped * 100)}%</Text>
    </View>
  );
}


function AudioCoachToggle() {
  const [enabled, setEnabled] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    isAudioCoachEnabled().then((v) => {
      setEnabled(v);
      setLoaded(true);
    });
  }, []);
  const toggle = async (v: boolean) => {
    setEnabled(v);
    await setAudioCoachEnabled(v);
    if (v) {
      // Welcome cue
      setTimeout(() => audioCoach.custom('Audio coach ativado. Vamos juntos!'), 200);
    }
  };
  if (!loaded) return null;
  return (
    <View style={{
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 12,
      paddingHorizontal: 12,
      gap: 12,
      borderRadius: 14,
      backgroundColor: 'rgba(0,245,176,0.06)',
      borderWidth: 1,
      borderColor: 'rgba(0,245,176,0.2)',
      marginTop: 6,
    }}>
      <View style={{
        width: 40, height: 40, borderRadius: 12,
        backgroundColor: 'rgba(0,245,176,0.18)',
        alignItems: 'center', justifyContent: 'center',
      }}>
        <Ionicons name="mic" size={20} color="#00F5B0" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: '#FFF', fontSize: 14, fontWeight: '800' }}>Audio Coach</Text>
        <Text style={{ color: '#A1A1AA', fontSize: 11, marginTop: 2 }}>
          Voz no treino · IA · Pro
        </Text>
      </View>
      <Switch
        value={enabled}
        onValueChange={toggle}
        thumbColor="#FFF"
        trackColor={{ false: '#3F3F46', true: '#00F5B0' }}
        testID="audio-coach-toggle"
      />
    </View>
  );
}


// ─── Main screen ────────────────────────────────────────
export default function ProfileScreen() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [showCalc, setShowCalc] = useState(false);
  const [showLBM, setShowLBM] = useState(false);
  const [showGoals, setShowGoals] = useState(false);
  const [goalCal, setGoalCal] = useState('');
  const [goalProt, setGoalProt] = useState('');
  const [goalCarbs, setGoalCarbs] = useState('');
  const [goalFat, setGoalFat] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  // Expansion state for the 4 collapsible sections
  const [openSection, setOpenSection] = useState<string | null>(null);
  const toggle = (id: string) => setOpenSection(prev => (prev === id ? null : id));

  const isPro = !!(profile?.is_pro || user?.is_pro);

  const fetchProfile = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/profile`, {
        headers: { Authorization: `Bearer ${token}` },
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

  const navTo = (href: Href) => () => router.push(href);
  const proGate = (href: Href) => () => isPro ? router.push(href) : router.push('/paywall');

  const handleLogout = () => {
    Alert.alert('Sair', 'Deseja realmente sair?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: logout },
    ]);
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
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        await AsyncStorage.removeItem('session_token');
        setShowDeleteModal(false);
        Alert.alert('Conta excluída', 'Todos os seus dados foram removidos permanentemente.',
          [{ text: 'OK', onPress: () => { logout(); router.replace('/'); } }]);
      }
    } catch { Alert.alert('Erro', 'Falha ao excluir conta'); }
    setDeleting(false);
  };

  const openGoalsModal = () => {
    const g = profile?.nutrition_goals || { calories: 2300, protein: 150, carbs: 250, fat: 70 };
    setGoalCal(String(g.calories));
    setGoalProt(String(g.protein));
    setGoalCarbs(String(g.carbs));
    setGoalFat(String(g.fat));
    setShowGoals(true);
  };

  const saveGoals = async () => {
    const token = await AsyncStorage.getItem('session_token');
    const body = {
      calories: parseInt(goalCal, 10) || 0,
      protein: parseInt(goalProt, 10) || 0,
      carbs: parseInt(goalCarbs, 10) || 0,
      fat: parseInt(goalFat, 10) || 0,
    };
    const res = await fetch(`${BACKEND_URL}/api/profile/nutrition-goals`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      setShowGoals(false);
      fetchProfile();
    }
  };

  // ─── derived ───
  const goals = profile?.nutrition_goals || { calories: 2300, protein: 150, carbs: 250, fat: 70 };
  const ate = {
    cal: Math.round(profile?.today_calories || 0),
    p: Math.round(profile?.today_protein || 0),
    c: Math.round(profile?.today_carbs || 0),
    f: Math.round(profile?.today_fat || 0),
  };
  const xpToNext = profile?.xp_to_next_level || 320;
  const xpProgress = profile && xpToNext > 0 ? Math.min(1, (profile.xp || 0) / (profile.xp + xpToNext)) : 0;
  const levelName = profile?.level_name || (profile && profile.level >= 30 ? 'Lenda' : profile && profile.level >= 15 ? 'Avançado' : profile && profile.level >= 5 ? 'Intermediário' : 'Novato');

  const initials = (profile?.name || user?.name || 'A')
    .split(' ').map(p => p[0]).slice(0, 2).join('').toUpperCase();

  return (
    <SafeScreen>
      <ScrollView
        style={s.scroll}
        contentContainerStyle={s.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}
      >
        {/* HEADER */}
        <View style={s.headerBar}>
          <Text style={s.headerTitle}>Perfil</Text>
          <TouchableOpacity onPress={navTo('/theme-settings')} style={s.gearBtn}>
            <Ionicons name="settings-outline" size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {/* HERO CARD */}
        <View style={s.heroCard}>
          <View style={s.avatarOuter}>
            <View style={s.avatarGlow} />
            {profile?.picture ? (
              <Image source={{ uri: profile.picture }} style={s.avatarImg} />
            ) : (
              <View style={s.avatarFallback}>
                <Text style={s.avatarInitials}>{initials}</Text>
              </View>
            )}
          </View>
          <Text style={s.userName}>{profile?.name || user?.name || 'Atleta'}</Text>
          <View style={s.levelPill}>
            <Ionicons name="ribbon" size={14} color="#22D3EE" />
            <Text style={s.levelText}>{levelName} · Nível {profile?.level || 1}</Text>
          </View>
          <Text style={s.xpHint}>{xpToNext} XP até o próximo nível</Text>
          <View style={s.xpTrack}>
            <LinearGradient
              colors={['#22E59A', '#22D3EE']}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
              style={[s.xpFill, { width: `${xpProgress * 100}%` }]}
            />
          </View>
        </View>

        {/* 4 STAT TILES */}
        <View style={s.statsRow}>
          <StatTile icon="flame" color="#F97316" value={profile?.streak ?? 0} label="DIAS STREAK" />
          <StatTile icon="barbell" color="#22D3EE" value={profile?.total_workouts ?? 0} label="TREINOS" />
          <StatTile icon="trophy" color="#FBBF24" value={profile?.total_prs ?? 0} label="PRS" />
          <StatTile icon="ribbon" color="#A78BFA" value={profile?.achievements_count ?? 0} label="CONQUISTAS" />
        </View>

        {/* RECORDES PESSOAIS */}
        <TouchableOpacity activeOpacity={0.85} onPress={navTo('/records')} style={s.prCard}>
          <View style={s.prHeader}>
            <View style={s.prTitleRow}>
              <View style={s.prTitleIcon}>
                <Ionicons name="trophy" size={20} color="#FBBF24" />
              </View>
              <Text style={s.prTitle}>Recordes Pessoais</Text>
            </View>
            <Text style={s.linkText}>Ver todos</Text>
          </View>
          <View style={s.prList}>
            {(profile?.prs && profile.prs.length > 0 ? profile.prs : [
              { exercise: 'Supino', value: '100kg', subtitle: '1RM' },
              { exercise: 'Agachamento', value: '140kg', subtitle: '1RM' },
              { exercise: '5K', value: '22:14', subtitle: 'Melhor tempo' },
            ]).slice(0, 3).map((pr, i) => (
              <View key={i} style={s.prRow}>
                <View>
                  <Text style={s.prExercise}>{pr.exercise}</Text>
                  <Text style={s.prSub}>{pr.subtitle}</Text>
                </View>
                <Text style={s.prValue}>{pr.value}</Text>
              </View>
            ))}
          </View>
        </TouchableOpacity>

        {/* QUICK PRO MENU */}
        <View style={s.cardPlain}>
          <MenuRow icon="calculator" color="#22D3EE" label="Calculadora de Macros" badge={isPro ? undefined : 'PRO'} onPress={() => isPro ? setShowCalc(true) : router.push('/paywall')} />
          <View style={s.divider} />
          <MenuRow icon="restaurant" color="#22E59A" label="Planejador Semanal" badge={isPro ? undefined : 'PRO'} onPress={proGate('/meal-planner')} />
          <View style={s.divider} />
          <MenuRow icon="sparkles" color="#A78BFA" label="Coach AI" badge={isPro ? undefined : 'PRO'} onPress={proGate('/coach-chat')} />
          <View style={s.divider} />
          <MenuRow icon="alert-circle" color="#FBBF24" label="Detector de Platô" badge={isPro ? undefined : 'PRO'} onPress={proGate('/(tabs)/progress')} />
          <View style={s.divider} />
          <MenuRow icon="time" color="#22C7FF" label="Histórico Completo" badge={isPro ? undefined : 'PRO'} onPress={proGate('/exercise-history')} />
          <View style={s.divider} />
          <MenuRow icon="body" color="#F97316" label="Recuperação Muscular" onPress={navTo('/(tabs)/progress')} />
        </View>

        {/* METAS NUTRICIONAIS */}
        <View style={s.cardPlain}>
          <View style={s.cardTopRow}>
            <Text style={s.cardTitle}>Metas Nutricionais</Text>
            <TouchableOpacity onPress={openGoalsModal}>
              <Text style={s.linkText}>Editar</Text>
            </TouchableOpacity>
          </View>
          <View style={s.macroRow}>
            <MacroRing value={ate.cal} max={goals.calories} color="#22E59A" label="Calorias" />
            <MacroRing value={ate.p} max={goals.protein} color="#22D3EE" label="Proteína" unit="g" />
            <MacroRing value={ate.c} max={goals.carbs} color="#A78BFA" label="Carbos" unit="g" />
            <MacroRing value={ate.f} max={goals.fat} color="#FBBF24" label="Gordura" unit="g" />
          </View>
        </View>

        {/* PRO HERO */}
        {!isPro && (
          <TouchableOpacity activeOpacity={0.9} onPress={navTo('/paywall')}>
            <LinearGradient
              colors={['#0a0a0a', '#0f1f3a', '#072036']}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
              style={s.proHero}
            >
              <View style={{ flex: 1 }}>
                <View style={s.proHeroTitleRow}>
                  <Ionicons name="diamond" size={20} color="#22D3EE" />
                  <Text style={s.proHeroTitle}>Desbloqueie o VythaLab Pro</Text>
                </View>
                <View style={{ marginTop: 14, gap: 8 }}>
                  {[
                    'Coach AI ilimitado',
                    'Planejador Semanal completo',
                    'Calculadora de Macros',
                    'Detector de Platô',
                    'Análises avançadas',
                  ].map((t, i) => (
                    <View key={i} style={s.proCheck}>
                      <Ionicons name="checkmark-circle" size={14} color="#22E59A" />
                      <Text style={s.proCheckText}>{t}</Text>
                    </View>
                  ))}
                </View>
                <LinearGradient
                  colors={['#22D3EE', '#22E59A']}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                  style={s.upgradeBtn}
                >
                  <Ionicons name="rocket" size={18} color="#000" />
                  <Text style={s.upgradeBtnText}>Upgrade agora</Text>
                </LinearGradient>
              </View>
            </LinearGradient>
          </TouchableOpacity>
        )}

        {/* COLLAPSIBLE SECTIONS */}
        <CollapsibleSection title="Insights & Coach" icon="bulb" color="#22D3EE" expanded={openSection === 'insights'} onToggle={() => toggle('insights')}>
          <MenuRow icon="document-text" color="#22D3EE" label="Resumo Semanal" onPress={navTo('/weekly-summary')} />
          <MenuRow icon="calculator" color="#22E59A" label="TDEE Auto-Recalcular" badge={isPro ? undefined : 'PRO'} onPress={proGate('/tdee-recalc')} />
          <MenuRow icon="sparkles" color="#A78BFA" label="Coach AI · Nutrição" badge={isPro ? undefined : 'PRO'} onPress={proGate('/coach-chat')} />
          <MenuRow icon="time" color="#22C7FF" label="Análise de Horário" badge="GRÁTIS" onPress={navTo('/training-time')} />
          <MenuRow icon="color-palette" color="#F472B6" label="Tema de Cores" badge={isPro ? undefined : '7 PRO'} onPress={navTo('/theme-settings')} />
        </CollapsibleSection>

        <CollapsibleSection title="Tracking Avançado" icon="analytics" color="#A78BFA" expanded={openSection === 'tracking'} onToggle={() => toggle('tracking')}>
          <MenuRow icon="trophy" color="#FBBF24" label="Metas ilimitadas" sub={isPro ? undefined : 'Free: 1 meta'} badge={isPro ? undefined : 'PRO'} onPress={proGate('/weekly-goals')} />
          <MenuRow icon="resize" color="#22D3EE" label="Medidas completas" badge={isPro ? undefined : 'PRO'} onPress={proGate('/(tabs)/progress')} />
          <MenuRow icon="calculator" color="#22E59A" label="Lean Mass Calculator" badge={isPro ? undefined : 'PRO'} onPress={() => isPro ? setShowLBM(true) : router.push('/paywall')} />
          <MenuRow icon="camera" color="#F472B6" label="Fotos de progresso" badge={isPro ? undefined : 'PRO'} onPress={proGate('/(tabs)/progress')} />
          <MenuRow icon="document" color="#A78BFA" label="Relatórios em PDF" badge={isPro ? undefined : 'PRO'} onPress={proGate('/weekly-summary')} />
          <MenuRow icon="cloud-download" color="#22C7FF" label="Exportar dados" badge={isPro ? undefined : 'PRO'} onPress={proGate('/(tabs)/progress')} />
        </CollapsibleSection>

        <CollapsibleSection title="Nutrição" icon="nutrition" color="#22E59A" expanded={openSection === 'nutrition'} onToggle={() => toggle('nutrition')}>
          <MenuRow icon="calculator" color="#22E59A" label="Metas Nutricionais" onPress={openGoalsModal} />
          <MenuRow icon="sparkles" color="#A78BFA" label="Macros Coach AI" badge={isPro ? undefined : 'PRO'} onPress={proGate('/macros-coach')} />
          <MenuRow icon="restaurant" color="#22D3EE" label="Receitas Inteligentes" badge={isPro ? undefined : 'PRO'} onPress={proGate('/my-recipes')} />
          <MenuRow icon="calendar" color="#F472B6" label="Plano Alimentar" badge={isPro ? undefined : 'PRO'} onPress={proGate('/meal-planner')} />
          <MenuRow icon="medical" color="#22C7FF" label="Suplementos" onPress={navTo('/(tabs)/nutrition')} />
          <MenuRow icon="water" color="#22C7FF" label="Hidratação" onPress={navTo('/(tabs)/nutrition')} />
        </CollapsibleSection>

        <CollapsibleSection title="Personalização" icon="brush" color="#F472B6" expanded={openSection === 'custom'} onToggle={() => toggle('custom')}>
          <MenuRow icon="color-palette" color="#F472B6" label="Temas" sub="8 temas de cores" onPress={navTo('/theme-settings')} />
          <MenuRow icon="ribbon" color="#A78BFA" label="Conquistas" sub="110+ conquistas Pro" onPress={navTo('/achievements')} />
          <MenuRow icon="apps" color="#22D3EE" label="Widgets" onPress={navTo('/theme-settings')} />
          <MenuRow icon="notifications" color="#FBBF24" label="Notificações" onPress={navTo('/notifications')} />
          <MenuRow icon="speedometer" color="#22E59A" label="Unidades" onPress={navTo('/theme-settings')} />
          <MenuRow icon="trail-sign" color="#F97316" label="Plano de Corrida" sub="IA · Pro" onPress={navTo('/running-plan')} />
          <MenuRow icon="sparkles" color="#A855F7" label="Insights Semanais" sub="IA · Pro" onPress={navTo('/weekly-insights')} />
          <AudioCoachToggle />
        </CollapsibleSection>

        {/* METAS ATIVAS */}
        <View style={s.cardPlain}>
          <View style={s.cardTopRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="trending-up" size={18} color="#22E59A" />
              <Text style={s.cardTitle}>Metas Ativas</Text>
            </View>
            <TouchableOpacity onPress={navTo('/weekly-goals')}>
              <Text style={s.linkText}>Editar</Text>
            </TouchableOpacity>
          </View>
          <GoalProgress label="Perder 5kg" current={4.2} target={5} unit="kg" pct={0.84} />
          <GoalProgress label="Correr 10km" current={3} target={10} unit="km" pct={0.30} />
          <GoalProgress label="Dormir 8h por noite" current={6.4} target={8} unit="h" pct={0.80} />
        </View>

        {/* PRO COMPACT BANNER */}
        {!isPro && (
          <TouchableOpacity activeOpacity={0.9} onPress={navTo('/paywall')} style={s.proCompactWrap}>
            <LinearGradient
              colors={['#22D3EE', '#22E59A']}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
              style={s.proCompact}
            >
              <Ionicons name="diamond" size={20} color="#000" />
              <View style={{ flex: 1 }}>
                <Text style={s.proCompactTitle}>VythaLab Pro</Text>
                <Text style={s.proCompactSub}>Desbloqueie tudo agora</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#000" />
            </LinearGradient>
          </TouchableOpacity>
        )}

        {/* AUTH BUTTONS */}
        <TouchableOpacity style={s.logoutBtn} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={20} color="#60A5FA" />
          <Text style={s.logoutText}>Sair da conta</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.deleteBtn} onPress={() => setShowDeleteModal(true)}>
          <Ionicons name="trash-outline" size={20} color="#FF4D6D" />
          <Text style={s.deleteText}>Excluir conta</Text>
        </TouchableOpacity>

        {/* FOOTER */}
        <View style={s.footerLinks}>
          <TouchableOpacity onPress={navTo('/privacy')}><Text style={s.footerLink}>Privacidade</Text></TouchableOpacity>
          <Text style={s.footerDot}>·</Text>
          <TouchableOpacity onPress={navTo('/terms')}><Text style={s.footerLink}>Termos</Text></TouchableOpacity>
          <Text style={s.footerDot}>·</Text>
          <TouchableOpacity onPress={() => Alert.alert('Suporte', 'contato@fitkeep.com.br')}><Text style={s.footerLink}>Suporte</Text></TouchableOpacity>
        </View>
        <Text style={s.footerVersion}>VythaLab v1.0.0</Text>
      </ScrollView>

      {/* MACRO CALCULATOR MODAL */}
      <Modal visible={showCalc} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowCalc(false)}>
        <MacroCalculator onClose={() => setShowCalc(false)} onApply={() => { setShowCalc(false); fetchProfile(); }} />
      </Modal>
      {/* LEAN MASS MODAL */}
      <Modal visible={showLBM} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowLBM(false)}>
        <LeanMassCalculator onClose={() => setShowLBM(false)} />
      </Modal>

      {/* GOALS MODAL */}
      <Modal visible={showGoals} transparent animationType="fade">
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Editar Metas Nutricionais</Text>
            <Text style={s.modalLabel}>Calorias</Text>
            <TextInput style={s.input} keyboardType="numeric" value={goalCal} onChangeText={setGoalCal} placeholderTextColor="#52525B" />
            <Text style={s.modalLabel}>Proteína (g)</Text>
            <TextInput style={s.input} keyboardType="numeric" value={goalProt} onChangeText={setGoalProt} placeholderTextColor="#52525B" />
            <Text style={s.modalLabel}>Carbos (g)</Text>
            <TextInput style={s.input} keyboardType="numeric" value={goalCarbs} onChangeText={setGoalCarbs} placeholderTextColor="#52525B" />
            <Text style={s.modalLabel}>Gordura (g)</Text>
            <TextInput style={s.input} keyboardType="numeric" value={goalFat} onChangeText={setGoalFat} placeholderTextColor="#52525B" />
            <View style={s.modalActions}>
              <TouchableOpacity style={s.modalCancel} onPress={() => setShowGoals(false)}><Text style={s.modalCancelText}>Cancelar</Text></TouchableOpacity>
              <TouchableOpacity style={s.modalConfirm} onPress={saveGoals}><Text style={s.modalConfirmText}>Salvar</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* DELETE MODAL */}
      <Modal visible={showDeleteModal} transparent animationType="fade">
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Excluir conta</Text>
            <Text style={s.modalDesc}>Essa ação é permanente. Digite EXCLUIR para confirmar.</Text>
            <TextInput style={s.input} value={deleteConfirmText} onChangeText={setDeleteConfirmText} placeholder="EXCLUIR" placeholderTextColor="#52525B" autoCapitalize="characters" />
            <View style={s.modalActions}>
              <TouchableOpacity style={s.modalCancel} onPress={() => setShowDeleteModal(false)}><Text style={s.modalCancelText}>Cancelar</Text></TouchableOpacity>
              <TouchableOpacity style={[s.modalConfirm, { backgroundColor: '#FF4D6D' }]} onPress={handleDeleteAccount} disabled={deleting}>
                <Text style={[s.modalConfirmText, { color: '#FFF' }]}>{deleting ? 'Excluindo…' : 'Excluir'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeScreen>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#000' },
  scrollContent: { padding: 16, paddingBottom: 60 },

  // Header bar
  headerBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  headerTitle: { color: '#FFF', fontSize: 26, fontWeight: '900', letterSpacing: -0.5 },
  gearBtn: { width: 42, height: 42, borderRadius: 14, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A', alignItems: 'center', justifyContent: 'center' },

  // Hero
  heroCard: {
    backgroundColor: '#0A0A0A', borderRadius: 22, borderWidth: 1, borderColor: '#1A1A1A',
    padding: 24, alignItems: 'center', marginBottom: 16,
  },
  avatarOuter: { width: 100, height: 100, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  avatarGlow: { position: 'absolute', width: 110, height: 110, borderRadius: 55, backgroundColor: '#22D3EE', opacity: 0.25 },
  avatarImg: { width: 90, height: 90, borderRadius: 45, borderWidth: 2.5, borderColor: '#22D3EE' },
  avatarFallback: { width: 90, height: 90, borderRadius: 45, borderWidth: 2.5, borderColor: '#22D3EE', backgroundColor: '#0F2A36', alignItems: 'center', justifyContent: 'center' },
  avatarInitials: { color: '#FFF', fontSize: 30, fontWeight: '900' },
  userName: { color: '#FFF', fontSize: 22, fontWeight: '900', letterSpacing: -0.5 },
  levelPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1.5, borderColor: '#22D3EE', marginTop: 10 },
  levelText: { color: '#22D3EE', fontWeight: '800', fontSize: 13 },
  xpHint: { color: '#A1A1AA', fontSize: 12, fontWeight: '500', marginTop: 14 },
  xpTrack: { width: '100%', height: 6, borderRadius: 3, backgroundColor: '#1A1A1A', marginTop: 8, overflow: 'hidden' },
  xpFill: { height: '100%', borderRadius: 3 },

  // Stats row
  statsRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  statTile: { flex: 1, backgroundColor: '#0A0A0A', borderRadius: 16, borderWidth: 1, borderColor: '#1A1A1A', padding: 12, alignItems: 'center' },
  statIconBg: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  statVal: { color: '#FFF', fontSize: 18, fontWeight: '900' },
  statLabel: { color: '#71717A', fontSize: 9, fontWeight: '700', marginTop: 2, letterSpacing: 0.3 },

  // PR card
  prCard: { backgroundColor: '#1A1408', borderRadius: 18, borderWidth: 1.5, borderColor: '#FBBF2440', padding: 16, marginBottom: 16 },
  prHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  prTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  prTitleIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: '#FBBF2422', alignItems: 'center', justifyContent: 'center' },
  prTitle: { color: '#FFF', fontSize: 16, fontWeight: '800' },
  prList: { marginTop: 14, gap: 12 },
  prRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  prExercise: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  prSub: { color: '#A1A1AA', fontSize: 11, fontWeight: '500', marginTop: 2 },
  prValue: { color: '#FBBF24', fontSize: 18, fontWeight: '900' },

  // Generic card
  cardPlain: { backgroundColor: '#0A0A0A', borderRadius: 18, borderWidth: 1, borderColor: '#1A1A1A', padding: 14, marginBottom: 16 },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  cardTitle: { color: '#FFF', fontSize: 16, fontWeight: '800' },
  linkText: { color: '#22D3EE', fontSize: 12, fontWeight: '700' },
  divider: { height: 1, backgroundColor: '#1A1A1A', marginVertical: 4 },

  // Menu row
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  menuIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  menuLabel: { color: '#FFF', fontSize: 14, fontWeight: '600' },
  menuSub: { color: '#71717A', fontSize: 11, fontWeight: '500', marginTop: 2 },
  proBadge: { backgroundColor: '#FBBF2422', borderColor: '#FBBF24', borderWidth: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  proBadgeText: { color: '#FBBF24', fontSize: 10, fontWeight: '900', letterSpacing: 0.3 },
  freeBadge: { backgroundColor: '#22E59A22', borderColor: '#22E59A', borderWidth: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  freeBadgeText: { color: '#22E59A', fontSize: 10, fontWeight: '900', letterSpacing: 0.3 },

  // Macro rings
  macroRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  macroCol: { flex: 1, alignItems: 'center' },
  ringWrap: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  ringTrack: { position: 'absolute', width: 64, height: 64, borderRadius: 32, borderWidth: 4 },
  ringFill: { position: 'absolute', width: 64, height: 64, borderRadius: 32, borderWidth: 4 },
  ringInner: { alignItems: 'center', justifyContent: 'center' },
  ringValue: { color: '#FFF', fontSize: 12, fontWeight: '900' },
  ringUnit: { color: '#71717A', fontSize: 9, fontWeight: '700' },
  ringMax: { color: '#71717A', fontSize: 9, fontWeight: '500' },
  macroLabel: { color: '#A1A1AA', fontSize: 10, fontWeight: '700', marginTop: 6, textTransform: 'uppercase' },

  // Pro hero
  proHero: { borderRadius: 22, padding: 18, marginBottom: 16, borderWidth: 1, borderColor: '#22D3EE40' },
  proHeroTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  proHeroTitle: { color: '#FFF', fontSize: 18, fontWeight: '900', letterSpacing: -0.3 },
  proCheck: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  proCheckText: { color: '#D4D4D8', fontSize: 13, fontWeight: '500' },
  upgradeBtn: { marginTop: 18, height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10 },
  upgradeBtnText: { color: '#000', fontWeight: '900', fontSize: 16 },

  // Section card
  sectionCard: { backgroundColor: '#0A0A0A', borderRadius: 18, borderWidth: 1, borderColor: '#1A1A1A', padding: 14, marginBottom: 12 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sectionIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { flex: 1, color: '#FFF', fontSize: 16, fontWeight: '800' },

  // Goal item
  goalItem: { marginBottom: 14 },
  goalRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  goalLabel: { color: '#FFF', fontSize: 13, fontWeight: '600' },
  goalValue: { color: '#71717A', fontSize: 12, fontWeight: '500' },
  goalTrack: { height: 8, borderRadius: 4, backgroundColor: '#1A1A1A', overflow: 'hidden' },
  goalFill: { height: '100%', borderRadius: 4 },
  goalPct: { color: '#22E59A', fontSize: 11, fontWeight: '700', marginTop: 4 },

  // Pro compact
  proCompactWrap: { marginBottom: 16 },
  proCompact: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 18 },
  proCompactTitle: { color: '#000', fontSize: 16, fontWeight: '900' },
  proCompactSub: { color: '#000A', fontSize: 12, fontWeight: '500' },

  // Auth buttons
  logoutBtn: { marginTop: 8, borderWidth: 1, borderColor: '#2563EB50', backgroundColor: '#2563EB10', borderRadius: 18, height: 56, justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: 10 },
  logoutText: { color: '#60A5FA', fontWeight: '700', fontSize: 16 },
  deleteBtn: { marginTop: 12, borderWidth: 1, borderColor: '#FF4D6D40', backgroundColor: '#FF4D6D10', borderRadius: 18, height: 56, justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: 10 },
  deleteText: { color: '#FF4D6D', fontWeight: '700', fontSize: 16 },

  // Footer
  footerLinks: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 22 },
  footerLink: { color: '#A1A1AA', fontSize: 12, fontWeight: '500', textDecorationLine: 'underline' },
  footerDot: { color: '#52525B' },
  footerVersion: { color: '#52525B', fontSize: 11, textAlign: 'center', marginTop: 12 },

  // Modals
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: '#0A0A0A', borderRadius: 14, padding: 24, borderWidth: 1, borderColor: '#27272A' },
  modalTitle: { color: '#FFF', fontSize: 18, fontWeight: '900', marginBottom: 8 },
  modalDesc: { color: '#A1A1AA', fontSize: 13, marginBottom: 14 },
  modalLabel: { color: '#A1A1AA', fontSize: 11, fontWeight: '700', marginTop: 8, marginBottom: 4 },
  input: { backgroundColor: '#121212', borderRadius: 10, padding: 12, fontSize: 14, color: '#FFF', borderWidth: 1, borderColor: '#27272A' },
  modalActions: { flexDirection: 'row', gap: 8, marginTop: 16 },
  modalCancel: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center', backgroundColor: '#27272A' },
  modalCancelText: { color: '#FFF', fontWeight: '700' },
  modalConfirm: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center', backgroundColor: '#22D3EE' },
  modalConfirmText: { color: '#000', fontWeight: '900' },
});
