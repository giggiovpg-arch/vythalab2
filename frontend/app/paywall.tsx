import { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SafeScreen from '../components/SafeScreen';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { purchaseSubscription, PRODUCT_IDS } from '../lib/iap';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Plan {
  product_id: string;
  title: string;
  price_text: string;
  period: string;
  description: string;
  savings_text?: string;
  badge?: string;
}

interface FeatureRow {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  desc: string;
  highlight?: boolean;
}
interface FeatureCategory {
  title: string;
  emoji: string;
  items: FeatureRow[];
}

const FEATURE_CATEGORIES: FeatureCategory[] = [
  {
    title: 'Inteligência Artificial',
    emoji: '🤖',
    items: [
      { icon: 'sparkles', title: 'Coach AI ilimitado', desc: 'Personal trainer no chat 24/7 com seus dados', highlight: true },
      { icon: 'barbell', title: 'Gerador de Treinos AI', desc: 'Treinos personalizados sem limite diário' },
      { icon: 'restaurant', title: 'Gerador de Receitas AI', desc: 'Receitas com seus ingredientes e macros' },
      { icon: 'nutrition', title: 'Macros Coach AI', desc: 'TDEE inteligente que se ajusta ao seu progresso' },
    ],
  },
  {
    title: 'Análises Avançadas',
    emoji: '📊',
    items: [
      { icon: 'trending-down', title: 'Detector de Plateau', desc: 'Identifica exercícios estagnados automaticamente' },
      { icon: 'analytics', title: 'Histórico completo', desc: 'Gráficos de 30, 90 e 365 dias' },
      { icon: 'pulse', title: 'Recuperação muscular', desc: 'Status detalhado de cada grupo muscular' },
      { icon: 'time', title: 'Análise de horário', desc: 'Descubra seus melhores horários de treino' },
      { icon: 'document-text', title: 'Resumo semanal', desc: 'Insights de progresso toda semana' },
    ],
  },
  {
    title: 'Tracking Detalhado',
    emoji: '🎯',
    items: [
      { icon: 'flag', title: 'Metas ilimitadas', desc: 'Crie quantas metas precisar (Free: 1)' },
      { icon: 'body', title: 'Medidas completas', desc: 'Braços, peito, cintura, pernas, ombros, panturrilhas' },
      { icon: 'calculator', title: 'Lean Mass Calculator', desc: 'Katch-McArdle TDEE com massa magra' },
      { icon: 'restaurant-outline', title: 'Planejador de refeições', desc: 'Monte cardápios semanais com suas receitas' },
    ],
  },
  {
    title: 'Personalização',
    emoji: '🎨',
    items: [
      { icon: 'color-palette', title: '8 temas de cores', desc: 'Ouro, Esmeralda, Safira, Rubi e mais' },
      { icon: 'trophy', title: '110+ conquistas Pro', desc: 'Desafios exclusivos para destravar' },
      { icon: 'flash', title: 'Sem anúncios', desc: 'Experiência limpa e focada' },
    ],
  },
];

export default function PaywallScreen() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const { theme } = useTheme();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>(PRODUCT_IDS.yearly);
  const [purchasing, setPurchasing] = useState(false);

  useEffect(() => {
    loadPlans();
  }, []);

  const loadPlans = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/subscription/plans`);
      if (res.ok) {
        const data = await res.json();
        setPlans(data.plans || []);
      }
    } catch (e) {
      console.log('plans load failed', e);
    } finally {
      setLoading(false);
    }
  };

  const handlePurchase = async () => {
    if (!selectedId || purchasing) return;
    setPurchasing(true);
    try {
      const purchase = await purchaseSubscription(selectedId);
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/subscription/validate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
        body: JSON.stringify(purchase),
      });
      if (!res.ok) throw new Error('validation failed');
      await refreshUser();
      Alert.alert(
        'Bem-vindo ao Pro!',
        'Sua assinatura foi ativada com sucesso. Aproveite todos os recursos!',
        [{ text: 'Vamos lá!', onPress: () => router.back() }],
      );
    } catch (e) {
      Alert.alert('Erro', 'Não foi possível concluir a compra. Tente novamente.');
    } finally {
      setPurchasing(false);
    }
  };

  const handleRestore = async () => {
    setPurchasing(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/subscription/restore`, {
        method: 'POST',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        credentials: 'include',
      });
      const data = await res.json();
      if (data.is_pro) {
        await refreshUser();
        Alert.alert('Restaurada!', 'Sua assinatura Pro foi restaurada.', [
          { text: 'OK', onPress: () => router.back() },
        ]);
      } else {
        Alert.alert('Nenhuma assinatura', data.message || 'Não encontramos uma assinatura válida.');
      }
    } catch (e) {
      Alert.alert('Erro', 'Falha ao restaurar.');
    } finally {
      setPurchasing(false);
    }
  };

  if (loading) {
    return (
      <SafeScreen>
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={theme.accent} />
        </View>
      </SafeScreen>
    );
  }

  const totalFeatures = FEATURE_CATEGORIES.reduce((sum, c) => sum + c.items.length, 0);

  return (
    <SafeScreen includeBottom>
      <View style={[styles.headerBar, { borderBottomColor: theme.borderColor }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={10} testID="paywall-close-btn">
          <Ionicons name="close" size={28} color="#FFFFFF" />
        </TouchableOpacity>
        <TouchableOpacity onPress={handleRestore} hitSlop={10}>
          <Text style={styles.restore}>Restaurar</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Hero */}
        <View style={[styles.heroIcon, { backgroundColor: theme.accent }]}>
          <Ionicons name="flash" size={44} color="#000000" />
        </View>
        <Text style={styles.title}>VythaLab Pro</Text>
        <Text style={styles.subtitle}>Desbloqueie todo o potencial do seu treino</Text>

        {/* Stats banner */}
        <View style={[styles.statsBanner, { borderColor: theme.borderColor, backgroundColor: theme.bgCard }]}>
          <View style={styles.statBlock}>
            <Text style={[styles.statNumber, { color: theme.accent }]}>{totalFeatures}+</Text>
            <Text style={styles.statLabel}>recursos exclusivos</Text>
          </View>
          <View style={[styles.statDivider, { backgroundColor: theme.borderColor }]} />
          <View style={styles.statBlock}>
            <Text style={[styles.statNumber, { color: theme.accent }]}>∞</Text>
            <Text style={styles.statLabel}>uso de IA ilimitado</Text>
          </View>
          <View style={[styles.statDivider, { backgroundColor: theme.borderColor }]} />
          <View style={styles.statBlock}>
            <Text style={[styles.statNumber, { color: theme.accent }]}>0</Text>
            <Text style={styles.statLabel}>anúncios</Text>
          </View>
        </View>

        {/* Categorized features */}
        {FEATURE_CATEGORIES.map((cat, ci) => (
          <View key={ci} style={styles.catBlock}>
            <View style={styles.catHeader}>
              <Text style={styles.catEmoji}>{cat.emoji}</Text>
              <Text style={styles.catTitle}>{cat.title}</Text>
            </View>
            <View style={[styles.benefits, { borderColor: theme.borderColor, backgroundColor: theme.bgCard }]}>
              {cat.items.map((b, i) => (
                <View
                  key={i}
                  style={[
                    styles.benefitRow,
                    i < cat.items.length - 1 && { borderBottomColor: theme.borderColor, borderBottomWidth: 1 },
                  ]}
                >
                  <View
                    style={[
                      styles.benefitIcon,
                      { backgroundColor: b.highlight ? theme.accent : theme.accentSoft },
                    ]}
                  >
                    <Ionicons
                      name={b.icon}
                      size={18}
                      color={b.highlight ? '#000' : theme.accent}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={styles.benefitTitle}>{b.title}</Text>
                      {b.highlight && (
                        <View style={[styles.newBadge, { backgroundColor: theme.accent }]}>
                          <Text style={styles.newBadgeText}>NOVO</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.benefitSub}>{b.desc}</Text>
                  </View>
                  <Ionicons name="checkmark-circle" size={18} color={theme.accent} />
                </View>
              ))}
            </View>
          </View>
        ))}

        {/* Plans */}
        <Text style={styles.plansHeader}>Escolha seu plano</Text>
        <View style={styles.plansBlock}>
          {plans.map((p) => {
            const selected = p.product_id === selectedId;
            return (
              <TouchableOpacity
                key={p.product_id}
                onPress={() => setSelectedId(p.product_id)}
                activeOpacity={0.85}
                testID={`plan-${p.product_id}`}
                style={[
                  styles.planCard,
                  { borderColor: theme.borderColor, backgroundColor: theme.bgCard },
                  selected && { borderColor: theme.accent, backgroundColor: theme.accent },
                ]}
              >
                <View style={styles.planHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.planTitle, selected && styles.planTitleSelected]}>
                      {p.title}
                    </Text>
                    <Text style={[styles.planDesc, selected && styles.planDescSelected]}>
                      {p.description}
                    </Text>
                  </View>
                  {p.badge ? (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{p.badge}</Text>
                    </View>
                  ) : null}
                </View>
                <View style={styles.planFooter}>
                  <Text style={[styles.priceText, selected && styles.priceTextSelected]}>
                    {p.price_text}
                  </Text>
                  <Text style={[styles.periodText, selected && styles.periodTextSelected]}>
                    /{p.period === 'year' ? 'ano' : 'mês'}
                  </Text>
                  {p.savings_text ? (
                    <Text style={styles.savings}>· {p.savings_text}</Text>
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.disclaimer}>
          Renovação automática. Cancele a qualquer momento na Google Play.{'\n'}
          Sem compromisso. Sem letras miúdas.
        </Text>
      </ScrollView>

      <View style={[styles.ctaBar, { borderTopColor: theme.borderColor, backgroundColor: theme.bgTint }]}>
        <TouchableOpacity
          style={[styles.cta, { backgroundColor: theme.accent }, purchasing && { opacity: 0.6 }]}
          onPress={handlePurchase}
          disabled={purchasing}
          activeOpacity={0.85}
          testID="paywall-cta"
        >
          {purchasing ? (
            <ActivityIndicator color="#000000" />
          ) : (
            <>
              <Ionicons name="flash" size={18} color="#000" />
              <Text style={styles.ctaText}>Tornar-se Pro</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  headerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  restore: { color: '#A1A1AA', fontSize: 14, fontWeight: '700' },
  scroll: { paddingHorizontal: 20, paddingBottom: 40 },
  heroIcon: {
    width: 80,
    height: 80,
    borderRadius: 24,
    alignSelf: 'center',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 16,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: -1,
  },
  subtitle: {
    color: '#A1A1AA',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 22,
    paddingHorizontal: 20,
    lineHeight: 20,
  },
  // Stats banner
  statsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 6,
    marginBottom: 24,
  },
  statBlock: { alignItems: 'center', flex: 1 },
  statNumber: { fontSize: 22, fontWeight: '900', letterSpacing: -0.5 },
  statLabel: { color: '#A1A1AA', fontSize: 10, fontWeight: '700', marginTop: 2, textAlign: 'center', textTransform: 'uppercase', letterSpacing: 0.4 },
  statDivider: { width: 1, alignSelf: 'stretch', marginVertical: 4 },
  // Categories
  catBlock: { marginBottom: 18 },
  catHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8, paddingHorizontal: 4 },
  catEmoji: { fontSize: 16 },
  catTitle: { color: '#FFF', fontSize: 13, fontWeight: '900', letterSpacing: 0.3, textTransform: 'uppercase' },
  benefits: {
    borderRadius: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
  },
  benefitIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  benefitTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  benefitSub: { color: '#A1A1AA', fontSize: 11, marginTop: 2, fontWeight: '500' },
  newBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  newBadgeText: { color: '#000', fontSize: 8, fontWeight: '900', letterSpacing: 0.4 },
  // Plans
  plansHeader: { color: '#FFF', fontSize: 13, fontWeight: '900', letterSpacing: 0.3, textTransform: 'uppercase', marginTop: 8, marginBottom: 10, textAlign: 'center' },
  plansBlock: { gap: 12 },
  planCard: {
    borderRadius: 16,
    padding: 18,
    borderWidth: 2,
  },
  planHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  planTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  planTitleSelected: { color: '#000000' },
  planDesc: { color: '#A1A1AA', fontSize: 12, marginTop: 4 },
  planDescSelected: { color: '#52525B' },
  badge: {
    backgroundColor: '#000000',
    borderColor: '#000000',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  planFooter: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' },
  priceText: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', letterSpacing: -1 },
  priceTextSelected: { color: '#000000' },
  periodText: { color: '#A1A1AA', fontSize: 14, fontWeight: '600', marginLeft: 4 },
  periodTextSelected: { color: '#52525B' },
  savings: { color: '#22C55E', fontSize: 13, fontWeight: '700', marginLeft: 8 },
  disclaimer: { color: '#71717A', fontSize: 11, textAlign: 'center', marginTop: 18, lineHeight: 16 },
  ctaBar: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  cta: {
    flexDirection: 'row',
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ctaText: { color: '#000000', fontSize: 16, fontWeight: '900', letterSpacing: 0.3 },
});
