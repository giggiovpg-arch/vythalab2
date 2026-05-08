import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Modal } from 'react-native';
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SafeScreen from '../components/SafeScreen';
import { haptic } from '../lib/haptic';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Achievement {
  id: string;
  name: string;
  desc: string;
  icon: string;
  category: string;
  trigger: string;
  threshold: number;
  pro_only: boolean;
  progress: number;
  progress_ratio: number;
  is_unlocked: boolean;
  is_pro_locked: boolean;
  is_free_preview: boolean;
}

interface Category {
  id: string;
  label: string;
  icon: string;
}

export default function AchievementsScreen() {
  const router = useRouter();
  const [data, setData] = useState<{ achievements: Achievement[]; categories: Category[]; total: number; unlocked_count: number; is_pro: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeCat, setActiveCat] = useState<string>('all');
  const [selected, setSelected] = useState<Achievement | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const t = await AsyncStorage.getItem('session_token');
      const r = await fetch(`${BACKEND_URL}/api/achievements`, { headers: { Authorization: `Bearer ${t}` } });
      if (r.ok) setData(await r.json());
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const filtered = (data?.achievements || []).filter((a) => activeCat === 'all' || a.category === activeCat);
  const unlocked = data?.unlocked_count || 0;
  const total = data?.total || 0;
  const overall = total > 0 ? Math.round((unlocked / total) * 100) : 0;

  return (
    <SafeScreen>
      <View style={styles.header}>
        <TouchableOpacity testID="ach-back" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color="#FFF" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Conquistas</Text>
          <Text style={styles.subtitle}>{unlocked} de {total} desbloqueadas · {overall}%</Text>
        </View>
        {data && !data.is_pro && (
          <TouchableOpacity onPress={() => router.push('/paywall')} style={styles.proCta}>
            <Ionicons name="diamond" size={12} color="#000" />
            <Text style={styles.proCtaText}>Pro</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Progress bar */}
      <View style={styles.progressOuter}>
        <View style={[styles.progressFill, { width: `${overall}%` }]} />
      </View>

      {/* Category filter */}
      <View style={{ height: 48 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
        {[{ id: 'all', label: 'Todas', icon: 'grid' }, ...(data?.categories || [])].map((c) => (
          <TouchableOpacity
            key={c.id}
            testID={`cat-${c.id}`}
            onPress={() => { haptic.light(); setActiveCat(c.id); }}
            style={[styles.catPill, activeCat === c.id && styles.catPillActive]}
          >
            <Ionicons name={c.icon as any} size={12} color={activeCat === c.id ? '#000' : '#A1A1AA'} />
            <Text style={[styles.catText, activeCat === c.id && styles.catTextActive]}>{c.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color="#FFF" /></View>
      ) : (
        <ScrollView contentContainerStyle={styles.gridWrap}>
          <View style={styles.grid}>
            {filtered.map((a) => {
              const locked = !a.is_unlocked;
              return (
                <TouchableOpacity
                  key={a.id}
                  testID={`ach-card-${a.id}`}
                  onPress={() => { haptic.light(); setSelected(a); }}
                  style={[styles.card, a.is_unlocked && styles.cardUnlocked, a.is_pro_locked && styles.cardProLocked]}
                  activeOpacity={0.85}
                >
                  <View style={[styles.iconCircle, a.is_unlocked ? styles.iconUnlocked : styles.iconLocked]}>
                    {a.is_pro_locked ? (
                      <Ionicons name="lock-closed" size={20} color="#FFD400" />
                    ) : (
                      <Ionicons name={a.icon as any} size={22} color={a.is_unlocked ? '#000' : '#52525B'} />
                    )}
                  </View>
                  <Text numberOfLines={2} style={[styles.cardName, locked && styles.cardNameLocked]}>{a.name}</Text>
                  {!locked ? (
                    <View style={styles.unlockedBadge}>
                      <Ionicons name="checkmark" size={9} color="#000" />
                      <Text style={styles.unlockedText}>OK</Text>
                    </View>
                  ) : (
                    <View style={styles.miniBar}>
                      <View style={[styles.miniBarFill, { width: `${Math.round(a.progress_ratio * 100)}%` }]} />
                    </View>
                  )}
                  {a.pro_only && <View style={styles.proTag}><Text style={styles.proTagText}>PRO</Text></View>}
                </TouchableOpacity>
              );
            })}
          </View>
          {filtered.length === 0 && <Text style={styles.empty}>Nenhuma conquista nesta categoria</Text>}
        </ScrollView>
      )}

      {/* Detail modal */}
      <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.detailCard}>
            <TouchableOpacity onPress={() => setSelected(null)} style={styles.closeIcon}>
              <Ionicons name="close" size={20} color="#FFF" />
            </TouchableOpacity>
            {selected && (
              <>
                <View style={[styles.detailIcon, selected.is_unlocked ? styles.iconUnlocked : styles.iconLocked]}>
                  {selected.is_pro_locked ? <Ionicons name="lock-closed" size={32} color="#FFD400" /> : <Ionicons name={selected.icon as any} size={36} color={selected.is_unlocked ? '#000' : '#52525B'} />}
                </View>
                <Text style={styles.detailName}>{selected.name}</Text>
                <Text style={styles.detailDesc}>{selected.desc}</Text>
                {selected.is_unlocked ? (
                  <View style={styles.unlockedBig}>
                    <Ionicons name="trophy" size={16} color="#000" />
                    <Text style={styles.unlockedBigText}>Desbloqueada!</Text>
                  </View>
                ) : selected.is_pro_locked ? (
                  <TouchableOpacity onPress={() => { setSelected(null); router.push('/paywall'); }} style={styles.proUnlockBtn}>
                    <Ionicons name="diamond" size={14} color="#000" />
                    <Text style={styles.proUnlockText}>Desbloquear com Pro</Text>
                  </TouchableOpacity>
                ) : (
                  <>
                    <Text style={styles.detailProgress}>{Math.round(selected.progress)} / {selected.threshold}</Text>
                    <View style={styles.detailBar}>
                      <View style={[styles.detailBarFill, { width: `${Math.round(selected.progress_ratio * 100)}%` }]} />
                    </View>
                  </>
                )}
              </>
            )}
          </View>
        </View>
      </Modal>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#1F1F22' },
  iconBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  title: { color: '#FFF', fontSize: 17, fontWeight: '800' },
  subtitle: { color: '#71717A', fontSize: 11, fontWeight: '600' },
  proCta: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#FFD400', borderRadius: 12 },
  proCtaText: { color: '#000', fontSize: 11, fontWeight: '900' },
  progressOuter: { height: 4, backgroundColor: '#1F1F22', marginHorizontal: 16, borderRadius: 2, marginTop: 12 },
  progressFill: { height: 4, backgroundColor: '#FFD400', borderRadius: 2 },
  catRow: { paddingHorizontal: 16, paddingVertical: 14, gap: 6, alignItems: 'center' },
  catPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 100, backgroundColor: '#0A0A0A', borderColor: '#27272A', borderWidth: 1, height: 32 },
  catPillActive: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  catText: { color: '#A1A1AA', fontSize: 11, fontWeight: '700' },
  catTextActive: { color: '#000', fontWeight: '800' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  gridWrap: { padding: 12, paddingBottom: 80 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: { width: '31%', aspectRatio: 0.85, backgroundColor: '#0A0A0A', borderColor: '#27272A', borderWidth: 1, borderRadius: 12, padding: 10, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  cardUnlocked: { borderColor: 'rgba(255,212,0,0.4)', backgroundColor: 'rgba(255,212,0,0.04)' },
  cardProLocked: { opacity: 0.55 },
  iconCircle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  iconUnlocked: { backgroundColor: '#FFD400' },
  iconLocked: { backgroundColor: '#1F1F22' },
  cardName: { color: '#FFF', fontSize: 10, fontWeight: '800', textAlign: 'center', minHeight: 24 },
  cardNameLocked: { color: '#A1A1AA' },
  miniBar: { width: '100%', height: 3, backgroundColor: '#1F1F22', borderRadius: 1.5, marginTop: 6, overflow: 'hidden' },
  miniBarFill: { height: 3, backgroundColor: '#FFD400', borderRadius: 1.5 },
  unlockedBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, backgroundColor: '#FFD400', borderRadius: 8, marginTop: 6 },
  unlockedText: { color: '#000', fontSize: 9, fontWeight: '900' },
  proTag: { position: 'absolute', top: 6, right: 6, paddingHorizontal: 5, paddingVertical: 1, backgroundColor: 'rgba(255,212,0,0.15)', borderRadius: 4, borderColor: 'rgba(255,212,0,0.4)', borderWidth: 1 },
  proTagText: { color: '#FFD400', fontSize: 7, fontWeight: '900', letterSpacing: 0.5 },
  empty: { color: '#71717A', textAlign: 'center', padding: 40, fontSize: 13 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  detailCard: { width: '100%', maxWidth: 360, backgroundColor: '#0A0A0A', borderColor: '#27272A', borderWidth: 1, borderRadius: 18, padding: 24, alignItems: 'center', position: 'relative' },
  closeIcon: { position: 'absolute', top: 12, right: 12, width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  detailIcon: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  detailName: { color: '#FFF', fontSize: 18, fontWeight: '900', textAlign: 'center', marginBottom: 6 },
  detailDesc: { color: '#A1A1AA', fontSize: 13, textAlign: 'center', marginBottom: 16, lineHeight: 18 },
  detailProgress: { color: '#FFD400', fontSize: 16, fontWeight: '800', marginBottom: 8 },
  detailBar: { width: '100%', height: 8, backgroundColor: '#1F1F22', borderRadius: 4, overflow: 'hidden' },
  detailBarFill: { height: 8, backgroundColor: '#FFD400', borderRadius: 4 },
  unlockedBig: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#FFD400', borderRadius: 10 },
  unlockedBigText: { color: '#000', fontSize: 13, fontWeight: '900' },
  proUnlockBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 18, paddingVertical: 12, backgroundColor: '#FFD400', borderRadius: 10 },
  proUnlockText: { color: '#000', fontSize: 13, fontWeight: '900' },
});
