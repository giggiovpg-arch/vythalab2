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

const BENEFITS = [
  { icon: 'sparkles' as const, title: 'IA ilimitada', subtitle: 'Treinos e receitas sem limite diário' },
  { icon: 'barbell' as const, title: 'Treinos ilimitados', subtitle: 'Salve quantos treinos quiser' },
  { icon: 'analytics' as const, title: 'Histórico completo', subtitle: 'Gráficos de 30, 90 e 365 dias' },
  { icon: 'body' as const, title: 'Medidas detalhadas', subtitle: 'Acompanhe braços, peito, cintura, pernas, ombros, panturrilhas' },
  { icon: 'trophy' as const, title: 'Conquistas Pro', subtitle: 'Desbloqueie 110+ conquistas exclusivas' },
  { icon: 'flash' as const, title: 'Sem anúncios', subtitle: 'Foco total no seu treino' },
];

export default function PaywallScreen() {
  const router = useRouter();
  const { refreshUser } = useAuth();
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
          <ActivityIndicator size="large" color="#FFFFFF" />
        </View>
      </SafeScreen>
    );
  }

  return (
    <SafeScreen includeBottom>
      <View style={styles.headerBar}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="close" size={28} color="#FFFFFF" />
        </TouchableOpacity>
        <TouchableOpacity onPress={handleRestore} hitSlop={10}>
          <Text style={styles.restore}>Restaurar</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.heroIcon}>
          <Ionicons name="flash" size={44} color="#000000" />
        </View>
        <Text style={styles.title}>FitPulse Pro</Text>
        <Text style={styles.subtitle}>Desbloqueie todo o potencial do seu treino</Text>

        <View style={styles.benefits}>
          {BENEFITS.map((b, i) => (
            <View key={i} style={styles.benefitRow}>
              <View style={styles.benefitIcon}>
                <Ionicons name={b.icon} size={20} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.benefitTitle}>{b.title}</Text>
                <Text style={styles.benefitSub}>{b.subtitle}</Text>
              </View>
              <Ionicons name="checkmark-circle" size={20} color="#FFFFFF" />
            </View>
          ))}
        </View>

        <View style={styles.plansBlock}>
          {plans.map((p) => {
            const selected = p.product_id === selectedId;
            return (
              <TouchableOpacity
                key={p.product_id}
                onPress={() => setSelectedId(p.product_id)}
                activeOpacity={0.85}
                style={[styles.planCard, selected && styles.planCardSelected]}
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
          Renovação automática. Cancele a qualquer momento na Google Play.
        </Text>
      </ScrollView>

      <View style={styles.ctaBar}>
        <TouchableOpacity
          style={[styles.cta, purchasing && { opacity: 0.6 }]}
          onPress={handlePurchase}
          disabled={purchasing}
          activeOpacity={0.85}
        >
          {purchasing ? (
            <ActivityIndicator color="#000000" />
          ) : (
            <Text style={styles.ctaText}>Continuar</Text>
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
  },
  restore: { color: '#A1A1AA', fontSize: 14, fontWeight: '600' },
  scroll: { paddingHorizontal: 20, paddingBottom: 40 },
  heroIcon: {
    width: 80,
    height: 80,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    alignSelf: 'center',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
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
    fontSize: 15,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 28,
  },
  benefits: {
    backgroundColor: '#0A0A0A',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#1F1F22',
    marginBottom: 24,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 12,
  },
  benefitIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#27272A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  benefitTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  benefitSub: { color: '#A1A1AA', fontSize: 12, marginTop: 2 },
  plansBlock: { gap: 12 },
  planCard: {
    borderRadius: 16,
    padding: 18,
    borderWidth: 2,
    borderColor: '#27272A',
    backgroundColor: '#0A0A0A',
  },
  planCardSelected: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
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
  disclaimer: { color: '#71717A', fontSize: 11, textAlign: 'center', marginTop: 18 },
  ctaBar: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#1F1F22',
  },
  cta: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
  },
  ctaText: { color: '#000000', fontSize: 16, fontWeight: '900', letterSpacing: 0.3 },
});
