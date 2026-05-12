/**
 * VythaLab — Perfil (Identity & Status).
 *
 * Refactored from a "kitchen-sink menu" into a premium identity surface.
 * Architecture (top → bottom):
 *
 *   1. Account Identity          ← avatar, level, XP, streak, PRs, conquistas
 *   2. Performance Identity      ← computed archetype (Hybrid / Strength / …)
 *   3. Biohacker Traits          ← glowing chips driven by real data
 *   4. VythaLab+ Status          ← premium ecosystem card (aspirational)
 *   5. Personalization           ← themes, notifications, units, audio coach
 *   6. Wearable Integrations     ← devices, sync status, last sync
 *   7. Account & Data            ← privacy, support, logout, delete (low hierarchy)
 *
 * Core app features (macro calc, plate detector, meal planner, etc.) have
 * been moved OUT of this screen into their proper tabs.
 */
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl,
  Alert, TextInput, Modal, Image, Switch, Platform,
} from 'react-native';
import SafeScreen from '../components/SafeScreen';
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { isAudioCoachEnabled, setAudioCoachEnabled, audioCoach } from '../lib/audioCoach';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

// ─── Palette ───────────────────────────────────────────────
const C = {
  bg0: '#000814',
  bg1: '#020617',
  card: 'rgba(13,18,28,0.85)',
  cardBorder: 'rgba(0,229,255,0.10)',
  text: '#FFFFFF',
  textMuted: '#94A3B8',
  textDim: '#64748B',
  accent: '#00F5A0',
  accent2: '#00E5FF',
  warn: '#FBBF24',
  bad: '#F87171',
  purple: '#A78BFA',
  pink: '#F472B6',
};

// ─── Types ─────────────────────────────────────────────────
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
  is_pro?: boolean;
}

interface IdentityResp {
  archetype: string;
  archetype_label: string;
  archetype_subtitle: string;
  archetype_color: string;
  archetype_icon: keyof typeof Ionicons.glyphMap;
  traits: { key: string; label: string; color: string; icon: keyof typeof Ionicons.glyphMap; score: number }[];
  wearable: {
    connected: boolean;
    source: string | null;
    last_synced: string | null;
    provider_label: string;
  };
  stats: {
    workouts_30d: number;
    runs_30d: number;
    avg_sleep_min_7d: number | null;
    avg_hrv_7d: number | null;
    avg_rhr_7d: number | null;
    streak_days: number;
    kcal_burn_avg_7d: number;
    meals_7d: number;
    waters_7d: number;
  };
}

// ─── Helpers ───────────────────────────────────────────────
function timeAgo(iso: string | null): string {
  if (!iso) return 'nunca';
  try {
    const t = new Date(iso).getTime();
    const diff = Date.now() - t;
    if (diff < 60_000) return 'agora';
    const m = Math.round(diff / 60_000);
    if (m < 60) return `${m} min atrás`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h}h atrás`;
    const d = Math.round(h / 24);
    return `${d}d atrás`;
  } catch { return '—'; }
}

// ─── Settings row primitive ────────────────────────────────
function Row({
  icon, color, label, sub, onPress, badge, danger,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  label: string;
  sub?: string;
  onPress?: () => void;
  badge?: string;
  danger?: boolean;
}) {
  return (
    <TouchableOpacity style={s.row} activeOpacity={0.75} onPress={onPress}>
      <View style={[s.rowIcon, { backgroundColor: `${color}1A`, borderColor: `${color}33` }]}>
        <Ionicons name={icon} size={16} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[s.rowLabel, danger && { color: C.bad }]}>{label}</Text>
        {sub ? <Text style={s.rowSub}>{sub}</Text> : null}
      </View>
      {badge ? (
        <View style={s.rowBadge}>
          <Text style={s.rowBadgeText}>{badge}</Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={16} color={C.textDim} />
    </TouchableOpacity>
  );
}

function AudioCoachToggle() {
  const [enabled, setEnabled] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    isAudioCoachEnabled().then((v) => { setEnabled(v); setLoaded(true); });
  }, []);
  const toggle = async (v: boolean) => {
    setEnabled(v);
    await setAudioCoachEnabled(v);
    if (v) setTimeout(() => audioCoach.custom('Audio coach ativado. Vamos juntos!'), 200);
  };
  if (!loaded) return null;
  return (
    <View style={s.toggleRow}>
      <View style={[s.rowIcon, { backgroundColor: `${C.accent}1A`, borderColor: `${C.accent}33` }]}>
        <Ionicons name="mic" size={16} color={C.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.rowLabel}>Audio Coach</Text>
        <Text style={s.rowSub}>Voz no treino · IA</Text>
      </View>
      <Switch
        value={enabled} onValueChange={toggle}
        thumbColor="#FFF" trackColor={{ false: '#27272A', true: C.accent }}
      />
    </View>
  );
}

// ─── Section title ─────────────────────────────────────────
function SectionLabel({ children }: { children: string }) {
  return <Text style={s.sectionLabel}>{children}</Text>;
}

// ─── Main screen ───────────────────────────────────────────
export default function ProfileScreen() {
  const { user, logout } = useAuth();
  const router = useRouter();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [identity, setIdentity] = useState<IdentityResp | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  const isPro = !!(profile?.is_pro || user?.is_pro);

  const fetchAll = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const headers = { Authorization: `Bearer ${token}` };
      const [pRes, iRes] = await Promise.all([
        fetch(`${BACKEND_URL}/api/profile`, { headers }),
        fetch(`${BACKEND_URL}/api/profile/identity`, { headers }),
      ]);
      if (pRes.ok) setProfile(await pRes.json());
      if (iRes.ok) setIdentity(await iRes.json());
    } catch (e) { console.log(e); }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  }, [fetchAll]);

  const navTo = (href: Href) => () => router.push(href);

  const handleLogout = () => {
    Alert.alert('Sair', 'Deseja realmente sair?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Sair',
        style: 'destructive',
        onPress: async () => {
          await logout();
          router.replace('/');
        },
      },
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
        method: 'DELETE', headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        await AsyncStorage.removeItem('session_token');
        setShowDeleteModal(false);
        // Redirect immediately to login; show toast-style alert afterwards.
        await logout();
        router.replace('/');
        setTimeout(() => {
          Alert.alert(
            'Conta excluída',
            'Todos os seus dados foram removidos permanentemente.',
          );
        }, 250);
      } else {
        Alert.alert('Erro', 'Falha ao excluir conta');
      }
    } catch { Alert.alert('Erro', 'Falha ao excluir conta'); }
    setDeleting(false);
  };

  // ─── Derived ───
  const xpToNext = profile?.xp_to_next_level || 320;
  const xpProgress = profile && xpToNext > 0
    ? Math.min(1, (profile.xp || 0) / ((profile.xp || 0) + xpToNext))
    : 0;
  const levelName = profile?.level_name
    || (profile && profile.level >= 30 ? 'Lenda'
      : profile && profile.level >= 15 ? 'Avançado'
        : profile && profile.level >= 5 ? 'Intermediário' : 'Novato');
  const initials = (profile?.name || user?.name || 'A')
    .split(' ').map(p => p[0]).slice(0, 2).join('').toUpperCase();

  return (
    <SafeScreen>
      <LinearGradient
        colors={[C.bg0, C.bg1, '#000']}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <ScrollView
        contentContainerStyle={s.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}
      >
        {/* ─── HEADER ─── */}
        <View style={s.header}>
          <View style={{ flex: 1 }}>
            <Text style={s.headerTitle}>Perfil</Text>
            <Text style={s.headerSubtitle}>Identidade & Performance</Text>
          </View>
          <TouchableOpacity onPress={navTo('/theme-settings')} style={s.gear}>
            <Ionicons name="settings-outline" size={20} color="#FFF" />
          </TouchableOpacity>
        </View>

        {/* ─── 1. ACCOUNT IDENTITY ─── */}
        <View style={s.heroCard}>
          <LinearGradient
            colors={['rgba(0,229,255,0.10)', 'rgba(0,245,160,0.04)', 'transparent']}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={s.heroTop}>
            <View style={s.avatarWrap}>
              <View style={s.avatarGlow} />
              {profile?.picture ? (
                <Image source={{ uri: profile.picture }} style={s.avatar} />
              ) : (
                <View style={s.avatarFallback}>
                  <Text style={s.avatarInitials}>{initials}</Text>
                </View>
              )}
              {identity?.wearable.connected && (
                <View style={s.wearableDot}>
                  <Ionicons name="pulse" size={9} color="#000" />
                </View>
              )}
            </View>
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text style={s.userName} numberOfLines={1}>{profile?.name || user?.name || 'Atleta'}</Text>
              <Text style={s.userMeta} numberOfLines={1}>{profile?.email || user?.email}</Text>
              <View style={s.levelChip}>
                <Ionicons name="ribbon" size={11} color={C.accent2} />
                <Text style={s.levelChipText}>{levelName} · Nv {profile?.level || 1}</Text>
              </View>
            </View>
          </View>

          {/* XP track */}
          <View style={s.xpBlock}>
            <View style={s.xpHeaderRow}>
              <Text style={s.xpLabel}>XP</Text>
              <Text style={s.xpHint}>{xpToNext} até o próximo nível</Text>
            </View>
            <View style={s.xpTrack}>
              <LinearGradient
                colors={[C.accent2, C.accent]}
                start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                style={[s.xpFill, { width: `${xpProgress * 100}%` }]}
              />
            </View>
          </View>

          {/* 4 inline mini-stats */}
          <View style={s.miniRow}>
            <MiniStat icon="flame" color="#FB923C" value={profile?.streak ?? 0} label="STREAK" />
            <MiniStat icon="barbell" color={C.accent2} value={profile?.total_workouts ?? 0} label="TREINOS" />
            <MiniStat icon="trophy" color={C.warn} value={profile?.total_prs ?? 0} label="PRS" />
            <TouchableOpacity onPress={navTo('/achievements')} activeOpacity={0.8} style={s.miniStatBtn}>
              <View style={[s.miniIcon, { backgroundColor: `${C.purple}1A`, borderColor: `${C.purple}33` }]}>
                <Ionicons name="medal" size={13} color={C.purple} />
              </View>
              <Text style={s.miniVal}>{profile?.achievements_count ?? 0}</Text>
              <Text style={s.miniLbl}>CONQUISTAS</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ─── 2. PERFORMANCE IDENTITY ─── */}
        <SectionLabel>PERFORMANCE IDENTITY</SectionLabel>
        <View style={[s.identityCard, { borderColor: `${identity?.archetype_color || C.accent2}40` }]}>
          <LinearGradient
            colors={[`${identity?.archetype_color || C.accent2}25`, 'transparent']}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={s.identityTop}>
            <View style={[s.identityIcon, { backgroundColor: `${identity?.archetype_color || C.accent2}1F`, borderColor: `${identity?.archetype_color || C.accent2}60` }]}>
              <Ionicons name={identity?.archetype_icon || 'compass'} size={26} color={identity?.archetype_color || C.accent2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.identityEyebrow}>ARQUÉTIPO ATUAL</Text>
              <Text style={[s.identityLabel, { color: identity?.archetype_color || C.text }]}>
                {identity?.archetype_label || 'Em descoberta…'}
              </Text>
            </View>
          </View>
          <Text style={s.identitySubtitle}>
            {identity?.archetype_subtitle || 'Continue treinando para revelar sua identidade de performance.'}
          </Text>
          <View style={s.identityStatsRow}>
            <IdentityStat label="Treinos · 30d" value={identity?.stats.workouts_30d ?? 0} />
            <View style={s.idStatDivider} />
            <IdentityStat label="Corridas · 30d" value={identity?.stats.runs_30d ?? 0} />
            <View style={s.idStatDivider} />
            <IdentityStat
              label="Sono · 7d"
              value={identity?.stats.avg_sleep_min_7d
                ? `${Math.floor(identity.stats.avg_sleep_min_7d / 60)}h${identity.stats.avg_sleep_min_7d % 60 || ''}`
                : '—'}
            />
          </View>
        </View>

        {/* ─── 3. BIOHACKER TRAITS ─── */}
        <SectionLabel>BIOHACKER TRAITS</SectionLabel>
        <View style={s.traitsCard}>
          {identity?.traits && identity.traits.length > 0 ? (
            <View style={s.traitsWrap}>
              {identity.traits.map((t) => (
                <View
                  key={t.key}
                  style={[s.traitChip, { borderColor: `${t.color}60`, backgroundColor: `${t.color}12` }]}
                >
                  <Ionicons name={t.icon} size={12} color={t.color} />
                  <Text style={[s.traitText, { color: t.color }]}>{t.label}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={s.emptyHint}>Sincronize seu wearable e registre treinos para revelar seus traços.</Text>
          )}
        </View>

        {/* ─── 4. VYTHALAB+ STATUS ─── */}
        <SectionLabel>VYTHALAB+ STATUS</SectionLabel>
        {isPro ? (
          <View style={s.proActiveCard}>
            <LinearGradient
              colors={['rgba(0,245,160,0.18)', 'rgba(0,229,255,0.10)', 'transparent']}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View style={s.proHeaderRow}>
              <View style={s.proDiamond}>
                <Ionicons name="diamond" size={18} color="#000" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.proActiveTitle}>VythaLab+ Ativo</Text>
                <Text style={s.proActiveSub}>Ecossistema completo desbloqueado</Text>
              </View>
              <View style={s.proPill}>
                <View style={s.proPillDot} />
                <Text style={s.proPillText}>ATIVO</Text>
              </View>
            </View>
            <View style={s.proFeatureGrid}>
              {[
                { icon: 'sparkles', label: 'AI Coach Ilimitado' },
                { icon: 'analytics', label: 'Performance Lab' },
                { icon: 'pulse', label: 'Recovery Intelligence' },
                { icon: 'trail-sign', label: 'Running AI' },
                { icon: 'restaurant', label: 'Metabolic Optimization' },
                { icon: 'cloud-download', label: 'Data Export' },
              ].map((f) => (
                <View key={f.label} style={s.proFeatChip}>
                  <Ionicons name={f.icon as any} size={11} color={C.accent} />
                  <Text style={s.proFeatText}>{f.label}</Text>
                </View>
              ))}
            </View>
            <TouchableOpacity style={s.manageBtn} onPress={navTo('/paywall')}>
              <Text style={s.manageBtnText}>Gerenciar assinatura</Text>
              <Ionicons name="chevron-forward" size={14} color={C.accent2} />
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity activeOpacity={0.9} onPress={navTo('/paywall')} style={s.proUpgradeCard}>
            <LinearGradient
              colors={['#001a26', '#002033', '#001020']}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View style={s.proHeaderRow}>
              <View style={s.proDiamondMuted}>
                <Ionicons name="diamond-outline" size={18} color={C.accent2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.proUpgradeTitle}>VythaLab+</Text>
                <Text style={s.proUpgradeSub}>Ecossistema premium de performance</Text>
              </View>
            </View>
            <Text style={s.proPitch}>
              Desbloqueie AI Coach ilimitado, Performance Lab, Recovery Intelligence e otimização metabólica.
            </Text>
            <View style={s.proFeatureGrid}>
              {[
                { icon: 'sparkles', label: 'AI Coach' },
                { icon: 'analytics', label: 'Performance Lab' },
                { icon: 'pulse', label: 'Recovery AI' },
                { icon: 'trail-sign', label: 'Running AI' },
              ].map((f) => (
                <View key={f.label} style={s.proFeatChip}>
                  <Ionicons name={f.icon as any} size={11} color={C.accent2} />
                  <Text style={s.proFeatText}>{f.label}</Text>
                </View>
              ))}
            </View>
            <LinearGradient
              colors={[C.accent2, C.accent]}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
              style={s.upgradeBtn}
            >
              <Ionicons name="rocket" size={15} color="#000" />
              <Text style={s.upgradeBtnText}>Ativar VythaLab+</Text>
            </LinearGradient>
          </TouchableOpacity>
        )}

        {/* ─── 5. PERSONALIZATION ─── */}
        <SectionLabel>PERSONALIZAÇÃO</SectionLabel>
        <View style={s.groupCard}>
          <Row icon="color-palette" color={C.pink} label="Temas" sub="8 estilos visuais" onPress={navTo('/theme-settings')} />
          <Divider />
          <Row icon="notifications-outline" color={C.warn} label="Notificações" sub="Lembretes e alertas" onPress={navTo('/notifications')} />
          <Divider />
          <Row icon="speedometer" color={C.accent} label="Unidades & Preferências" onPress={navTo('/theme-settings')} />
          <Divider />
          <Row icon="ribbon" color={C.purple} label="Conquistas" sub="Badges desbloqueadas" onPress={navTo('/achievements')} />
          <Divider />
          <AudioCoachToggle />
        </View>

        {/* ─── 6. WEARABLE INTEGRATIONS ─── */}
        <SectionLabel>INTEGRAÇÕES & WEARABLES</SectionLabel>
        <View style={s.wearableCard}>
          <View style={s.wearableHeaderRow}>
            <View style={[s.wearableIcon, identity?.wearable.connected
              ? { backgroundColor: `${C.accent}1F`, borderColor: `${C.accent}60` }
              : { backgroundColor: 'rgba(148,163,184,0.10)', borderColor: 'rgba(148,163,184,0.30)' }
            ]}>
              <Ionicons name="watch" size={20} color={identity?.wearable.connected ? C.accent : C.textMuted} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.wearableProvider}>
                {identity?.wearable.provider_label || 'Nenhum dispositivo'}
              </Text>
              <Text style={s.wearableSync}>
                {identity?.wearable.connected
                  ? `Sincronizado ${timeAgo(identity.wearable.last_synced)}`
                  : 'Conecte um wearable para análises avançadas'}
              </Text>
            </View>
            <View style={[s.statusDot, identity?.wearable.connected
              ? { backgroundColor: C.accent }
              : { backgroundColor: C.textDim }
            ]} />
          </View>
          <TouchableOpacity style={s.wearableManage} onPress={navTo('/(tabs)/saude')}>
            <Ionicons name={identity?.wearable.connected ? 'settings-outline' : 'add-circle-outline'} size={14} color={C.accent2} />
            <Text style={s.wearableManageText}>
              {identity?.wearable.connected ? 'Gerenciar sincronização' : 'Conectar Health Connect'}
            </Text>
            <Ionicons name="chevron-forward" size={14} color={C.accent2} style={{ marginLeft: 'auto' }} />
          </TouchableOpacity>
        </View>

        {/* ─── 7. ACCOUNT & DATA ─── */}
        <SectionLabel>CONTA & DADOS</SectionLabel>
        <View style={s.groupCard}>
          <Row icon="shield-checkmark-outline" color={C.accent2} label="Privacidade" onPress={navTo('/privacy')} />
          <Divider />
          <Row icon="document-text-outline" color={C.textMuted} label="Termos de Uso" onPress={navTo('/terms')} />
          <Divider />
          <Row icon="help-circle-outline" color={C.accent2} label="Suporte" sub="contato@vythalab.com"
            onPress={() => Alert.alert('Suporte', 'Envie um email para contato@vythalab.com')} />
          <Divider />
          <Row icon="log-out-outline" color="#60A5FA" label="Sair da conta" onPress={handleLogout} />
          <Divider />
          <Row icon="trash-outline" color={C.bad} label="Excluir conta" danger
            onPress={() => setShowDeleteModal(true)} />
        </View>

        <Text style={s.footerVersion}>VythaLab v1.0.0 · {Platform.OS}</Text>
      </ScrollView>

      {/* DELETE ACCOUNT MODAL */}
      <Modal visible={showDeleteModal} transparent animationType="fade">
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Excluir conta</Text>
            <Text style={s.modalDesc}>
              Essa ação é permanente. Todos os seus dados serão removidos.
              Digite EXCLUIR para confirmar.
            </Text>
            <TextInput
              style={s.input}
              value={deleteConfirmText} onChangeText={setDeleteConfirmText}
              placeholder="EXCLUIR" placeholderTextColor="#52525B"
              autoCapitalize="characters"
            />
            <View style={s.modalActions}>
              <TouchableOpacity style={s.modalCancel} onPress={() => setShowDeleteModal(false)}>
                <Text style={s.modalCancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.modalConfirm, { backgroundColor: C.bad }]}
                onPress={handleDeleteAccount}
                disabled={deleting}
              >
                <Text style={[s.modalConfirmText, { color: '#FFF' }]}>
                  {deleting ? 'Excluindo…' : 'Excluir'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeScreen>
  );
}

// ─── Subcomponents ────────────────────────────────────────
function MiniStat({ icon, color, value, label }: {
  icon: keyof typeof Ionicons.glyphMap; color: string; value: number | string; label: string;
}) {
  return (
    <View style={s.miniStatBtn}>
      <View style={[s.miniIcon, { backgroundColor: `${color}1A`, borderColor: `${color}33` }]}>
        <Ionicons name={icon} size={13} color={color} />
      </View>
      <Text style={s.miniVal}>{value}</Text>
      <Text style={s.miniLbl}>{label}</Text>
    </View>
  );
}

function IdentityStat({ label, value }: { label: string; value: number | string }) {
  return (
    <View style={s.idStat}>
      <Text style={s.idStatVal}>{value}</Text>
      <Text style={s.idStatLbl}>{label}</Text>
    </View>
  );
}

function Divider() {
  return <View style={s.divider} />;
}

// ─── Styles ───────────────────────────────────────────────
const s = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 80, gap: 0 },

  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 18 },
  headerTitle: { color: C.text, fontSize: 30, fontWeight: '900', letterSpacing: -0.8 },
  headerSubtitle: { color: C.accent2, fontSize: 11, fontWeight: '700', letterSpacing: 1.5, marginTop: 2 },
  gear: {
    width: 42, height: 42, borderRadius: 14,
    borderWidth: 1, borderColor: C.cardBorder,
    backgroundColor: 'rgba(13,18,28,0.6)',
    alignItems: 'center', justifyContent: 'center',
  },

  sectionLabel: {
    color: C.textMuted, fontSize: 10, fontWeight: '800',
    letterSpacing: 1.8, marginBottom: 10, marginTop: 22, marginLeft: 4,
  },

  // ─── 1. Hero Identity ───
  heroCard: {
    backgroundColor: C.card,
    borderWidth: 1, borderColor: C.cardBorder,
    borderRadius: 24, padding: 18, overflow: 'hidden',
  },
  heroTop: { flexDirection: 'row', alignItems: 'center' },
  avatarWrap: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
  avatarGlow: {
    position: 'absolute', width: 82, height: 82, borderRadius: 41,
    backgroundColor: C.accent2, opacity: 0.18,
  },
  avatar: {
    width: 64, height: 64, borderRadius: 32,
    borderWidth: 2, borderColor: C.accent2,
  },
  avatarFallback: {
    width: 64, height: 64, borderRadius: 32,
    borderWidth: 2, borderColor: C.accent2,
    backgroundColor: '#0A1A24',
    alignItems: 'center', justifyContent: 'center',
  },
  avatarInitials: { color: C.text, fontSize: 22, fontWeight: '900' },
  wearableDot: {
    position: 'absolute', bottom: -2, right: -2,
    width: 18, height: 18, borderRadius: 9,
    backgroundColor: C.accent, borderWidth: 2, borderColor: C.bg0,
    alignItems: 'center', justifyContent: 'center',
  },
  userName: { color: C.text, fontSize: 18, fontWeight: '900', letterSpacing: -0.4 },
  userMeta: { color: C.textDim, fontSize: 11, fontWeight: '500', marginTop: 2 },
  levelChip: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 9, paddingVertical: 4,
    borderRadius: 999, borderWidth: 1, borderColor: `${C.accent2}66`,
    backgroundColor: `${C.accent2}10`,
    marginTop: 8,
  },
  levelChipText: { color: C.accent2, fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },

  xpBlock: { marginTop: 16 },
  xpHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  xpLabel: { color: C.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  xpHint: { color: C.textDim, fontSize: 10, fontWeight: '600' },
  xpTrack: {
    height: 5, borderRadius: 3, marginTop: 6,
    backgroundColor: 'rgba(148,163,184,0.10)', overflow: 'hidden',
  },
  xpFill: { height: '100%', borderRadius: 3 },

  miniRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  miniStatBtn: {
    flex: 1, alignItems: 'center',
    paddingVertical: 10, paddingHorizontal: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.25)',
    borderWidth: 1, borderColor: 'rgba(148,163,184,0.08)',
  },
  miniIcon: {
    width: 28, height: 28, borderRadius: 9,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, marginBottom: 6,
  },
  miniVal: { color: C.text, fontSize: 15, fontWeight: '900' },
  miniLbl: { color: C.textDim, fontSize: 8, fontWeight: '800', letterSpacing: 0.5, marginTop: 1 },

  // ─── 2. Performance Identity ───
  identityCard: {
    backgroundColor: C.card,
    borderRadius: 22, borderWidth: 1.5,
    padding: 18, overflow: 'hidden',
  },
  identityTop: { flexDirection: 'row', alignItems: 'center' },
  identityIcon: {
    width: 52, height: 52, borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center', justifyContent: 'center',
  },
  identityEyebrow: { color: C.textMuted, fontSize: 9, fontWeight: '800', letterSpacing: 1.5, marginLeft: 12 },
  identityLabel: { fontSize: 20, fontWeight: '900', letterSpacing: -0.4, marginLeft: 12, marginTop: 2 },
  identitySubtitle: { color: C.textMuted, fontSize: 13, fontWeight: '500', marginTop: 12, lineHeight: 18 },
  identityStatsRow: {
    flexDirection: 'row', marginTop: 14, paddingTop: 14,
    borderTopWidth: 1, borderTopColor: 'rgba(148,163,184,0.10)',
    alignItems: 'center',
  },
  idStat: { flex: 1, alignItems: 'center' },
  idStatVal: { color: C.text, fontSize: 16, fontWeight: '900' },
  idStatLbl: { color: C.textDim, fontSize: 9, fontWeight: '700', letterSpacing: 0.5, marginTop: 2 },
  idStatDivider: { width: 1, height: 28, backgroundColor: 'rgba(148,163,184,0.15)' },

  // ─── 3. Biohacker Traits ───
  traitsCard: {
    backgroundColor: C.card, borderRadius: 18,
    borderWidth: 1, borderColor: C.cardBorder,
    padding: 14, minHeight: 60,
  },
  traitsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  traitChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 11, paddingVertical: 7,
    borderRadius: 999, borderWidth: 1,
  },
  traitText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.2 },
  emptyHint: { color: C.textDim, fontSize: 12, textAlign: 'center', paddingVertical: 8 },

  // ─── 4. VythaLab+ ───
  proActiveCard: {
    borderRadius: 22, overflow: 'hidden',
    borderWidth: 1.5, borderColor: `${C.accent}40`,
    backgroundColor: C.card, padding: 18,
  },
  proUpgradeCard: {
    borderRadius: 22, overflow: 'hidden',
    borderWidth: 1.5, borderColor: `${C.accent2}40`,
    padding: 18,
  },
  proHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  proDiamond: {
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center',
  },
  proDiamondMuted: {
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: `${C.accent2}1F`,
    borderWidth: 1, borderColor: `${C.accent2}60`,
    alignItems: 'center', justifyContent: 'center',
  },
  proActiveTitle: { color: C.text, fontSize: 17, fontWeight: '900', letterSpacing: -0.3 },
  proActiveSub: { color: C.textMuted, fontSize: 12, fontWeight: '500', marginTop: 2 },
  proUpgradeTitle: { color: C.text, fontSize: 18, fontWeight: '900', letterSpacing: -0.3 },
  proUpgradeSub: { color: C.accent2, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginTop: 2 },
  proPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 9, paddingVertical: 4,
    borderRadius: 999, borderWidth: 1, borderColor: C.accent,
    backgroundColor: `${C.accent}15`,
  },
  proPillDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.accent },
  proPillText: { color: C.accent, fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  proPitch: { color: C.textMuted, fontSize: 12, fontWeight: '500', marginTop: 12, lineHeight: 17 },
  proFeatureGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 14 },
  proFeatChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 9, paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(0,229,255,0.08)',
    borderWidth: 1, borderColor: 'rgba(0,229,255,0.20)',
  },
  proFeatText: { color: C.text, fontSize: 10, fontWeight: '700' },
  manageBtn: {
    marginTop: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 10, borderRadius: 12,
    borderWidth: 1, borderColor: `${C.accent2}40`,
    backgroundColor: 'rgba(0,229,255,0.06)',
  },
  manageBtnText: { color: C.accent2, fontSize: 12, fontWeight: '800', letterSpacing: 0.3 },
  upgradeBtn: {
    marginTop: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 12, borderRadius: 14,
  },
  upgradeBtnText: { color: '#000', fontSize: 14, fontWeight: '900', letterSpacing: 0.3 },

  // ─── 5. Groups (Personalization & Account) ───
  groupCard: {
    backgroundColor: C.card, borderRadius: 18,
    borderWidth: 1, borderColor: C.cardBorder,
    paddingHorizontal: 14, paddingVertical: 4,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  rowIcon: {
    width: 34, height: 34, borderRadius: 10,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
  rowLabel: { color: C.text, fontSize: 13, fontWeight: '700' },
  rowSub: { color: C.textDim, fontSize: 10, fontWeight: '500', marginTop: 2 },
  rowBadge: {
    paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6,
    backgroundColor: `${C.warn}1A`, borderWidth: 1, borderColor: C.warn,
  },
  rowBadgeText: { color: C.warn, fontSize: 9, fontWeight: '900', letterSpacing: 0.3 },
  divider: { height: 1, backgroundColor: 'rgba(148,163,184,0.08)', marginVertical: 0 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },

  // ─── 6. Wearables ───
  wearableCard: {
    backgroundColor: C.card, borderRadius: 18,
    borderWidth: 1, borderColor: C.cardBorder,
    padding: 14,
  },
  wearableHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  wearableIcon: {
    width: 44, height: 44, borderRadius: 13, borderWidth: 1.5,
    alignItems: 'center', justifyContent: 'center',
  },
  wearableProvider: { color: C.text, fontSize: 14, fontWeight: '800' },
  wearableSync: { color: C.textMuted, fontSize: 11, fontWeight: '500', marginTop: 2 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  wearableManage: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    marginTop: 12, paddingVertical: 10, paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(0,229,255,0.06)',
    borderWidth: 1, borderColor: 'rgba(0,229,255,0.20)',
  },
  wearableManageText: { color: C.accent2, fontSize: 12, fontWeight: '800' },

  // Footer
  footerVersion: { color: C.textDim, fontSize: 10, fontWeight: '600', textAlign: 'center', marginTop: 28 },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: '#0A0F1A', borderWidth: 1, borderColor: C.cardBorder, borderRadius: 22, padding: 22 },
  modalTitle: { color: C.text, fontSize: 19, fontWeight: '900' },
  modalDesc: { color: C.textMuted, fontSize: 13, marginTop: 8, marginBottom: 16, lineHeight: 18 },
  input: {
    color: C.text, fontSize: 14, fontWeight: '700',
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderWidth: 1, borderColor: C.cardBorder,
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12,
  },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  modalCancel: {
    flex: 1, paddingVertical: 12, borderRadius: 12,
    borderWidth: 1, borderColor: C.cardBorder, alignItems: 'center',
  },
  modalCancelText: { color: C.textMuted, fontWeight: '800' },
  modalConfirm: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  modalConfirmText: { fontWeight: '900' },
});
