import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import SafeScreen from '../components/SafeScreen';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { haptic } from '../lib/haptic';

export default function ThemeSettingsScreen() {
  const router = useRouter();
  const { theme, themeId, setThemeId, themes } = useTheme();
  const { user } = useAuth();

  const handlePick = (id: string, isPro: boolean) => {
    if (isPro && !user?.is_pro) {
      Alert.alert(
        'Tema Pro',
        'Este tema é exclusivo para usuários VythaLab Pro. Quer fazer upgrade?',
        [
          { text: 'Cancelar' },
          { text: 'Ver Pro', onPress: () => router.push('/paywall') },
        ]
      );
      return;
    }
    haptic.success();
    setThemeId(id);
  };

  return (
    <SafeScreen>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.title}>Tema de Cores</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 80 }}>
        <View style={styles.banner}>
          <Text style={styles.bannerEmoji}>{theme.emoji}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.bannerTitle}>Tema atual: {theme.name}</Text>
            <Text style={styles.bannerSub}>Personalize o visual do app</Text>
          </View>
          <View style={[styles.swatch, { backgroundColor: theme.accent }]} />
        </View>

        {!user?.is_pro && (
          <View style={styles.proInfo}>
            <Ionicons name="information-circle" size={16} color="#A1A1AA" />
            <Text style={styles.proInfoText}>
              Temas <Text style={{ fontWeight: '900', color: '#FFD400' }}>Pro</Text> personalizam botões, barras de progresso e destaques
            </Text>
          </View>
        )}

        <Text style={styles.sectHeader}>Escolha seu tema</Text>
        <View style={styles.grid}>
          {themes.map((t) => {
            const locked = t.isPro && !user?.is_pro;
            const active = themeId === t.id;
            return (
              <TouchableOpacity
                key={t.id}
                testID={`theme-${t.id}`}
                style={[
                  styles.card,
                  active && { borderColor: t.accent, borderWidth: 2 },
                  locked && { opacity: 0.7 },
                ]}
                onPress={() => handlePick(t.id, t.isPro)}
                activeOpacity={0.85}
              >
                {/* Color swatch */}
                <View style={[styles.colorPreview, { backgroundColor: t.accent }]}>
                  {locked ? (
                    <Ionicons name="lock-closed" size={18} color="#000" />
                  ) : active ? (
                    <Ionicons name="checkmark" size={20} color="#000" />
                  ) : (
                    <Text style={styles.cardEmoji}>{t.emoji}</Text>
                  )}
                </View>
                <Text style={styles.cardName}>{t.name}</Text>
                {t.isPro ? (
                  <View style={[styles.proPill, locked && { opacity: 0.7 }]}>
                    <Ionicons name="star" size={9} color="#000" />
                    <Text style={styles.proPillText}>PRO</Text>
                  </View>
                ) : (
                  <View style={styles.freePill}>
                    <Text style={styles.freePillText}>GRÁTIS</Text>
                  </View>
                )}

                {/* Mini preview: button + bar */}
                <View style={styles.previewRow}>
                  <View style={[styles.miniBtn, { backgroundColor: t.accent }]} />
                  <View style={styles.miniBarBg}>
                    <View style={[styles.miniBarFill, { backgroundColor: t.accent, width: '70%' }]} />
                  </View>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        {!user?.is_pro && (
          <TouchableOpacity testID="upgrade-banner" style={styles.upgradeBanner} onPress={() => router.push('/paywall')}>
            <Ionicons name="flash" size={18} color="#000" />
            <View style={{ flex: 1 }}>
              <Text style={styles.upTitle}>Desbloqueie 7 temas</Text>
              <Text style={styles.upSub}>+ Coach AI, metas ilimitadas, receitas ilimitadas</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#000" />
          </TouchableOpacity>
        )}
      </ScrollView>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: '#1F1F22' },
  backBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '800', color: '#FFF' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: '#0a0a0a', borderColor: '#27272A', borderWidth: 1, borderRadius: 14, marginBottom: 12 },
  bannerEmoji: { fontSize: 28 },
  bannerTitle: { color: '#FFF', fontSize: 15, fontWeight: '900' },
  bannerSub: { color: '#A1A1AA', fontSize: 11, fontWeight: '600', marginTop: 2 },
  swatch: { width: 36, height: 36, borderRadius: 18, borderColor: '#FFF', borderWidth: 2 },
  proInfo: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, backgroundColor: 'rgba(255,212,0,0.06)', borderColor: 'rgba(255,212,0,0.2)', borderWidth: 1, borderRadius: 10, marginBottom: 16 },
  proInfoText: { color: '#D4D4D8', fontSize: 11, fontWeight: '600', flex: 1, lineHeight: 16 },
  sectHeader: { color: '#A1A1AA', fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: { width: '48%', backgroundColor: '#0a0a0a', borderColor: '#27272A', borderWidth: 1, borderRadius: 14, padding: 12, alignItems: 'center', gap: 8 },
  colorPreview: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  cardEmoji: { fontSize: 26 },
  cardName: { color: '#FFF', fontSize: 13, fontWeight: '800' },
  proPill: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#FFD400', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  proPillText: { color: '#000', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  freePill: { backgroundColor: '#10B981', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  freePillText: { color: '#000', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'stretch', marginTop: 4 },
  miniBtn: { width: 24, height: 14, borderRadius: 4 },
  miniBarBg: { flex: 1, height: 5, backgroundColor: '#1F1F22', borderRadius: 3, overflow: 'hidden' },
  miniBarFill: { height: '100%', borderRadius: 3 },
  upgradeBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFD400', padding: 14, borderRadius: 12, marginTop: 18 },
  upTitle: { color: '#000', fontSize: 14, fontWeight: '900' },
  upSub: { color: '#000', fontSize: 11, opacity: 0.7, fontWeight: '700' },
});
