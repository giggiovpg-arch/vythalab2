import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useState, useEffect } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SafeScreen from '../components/SafeScreen';
import { WORKOUT_TEMPLATES, TEMPLATE_CATEGORIES, WorkoutTemplate } from '../lib/workoutTemplates';
import { handleProGate } from '../lib/proGate';
import { haptic } from '../lib/haptic';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

export default function TemplatesScreen() {
  const router = useRouter();
  const [category, setCategory] = useState<string>('all');
  const [isPro, setIsPro] = useState(false);
  const [importing, setImporting] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const token = await AsyncStorage.getItem('session_token');
        const r = await fetch(`${BACKEND_URL}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
        if (r.ok) { const u = await r.json(); setIsPro(!!u.is_pro); }
      } catch {}
    })();
  }, []);

  const filtered = WORKOUT_TEMPLATES.filter(t => category === 'all' || t.category === category);

  const importTemplate = async (template: WorkoutTemplate) => {
    if (template.is_pro && !isPro) {
      router.push('/paywall');
      return;
    }
    haptic.light();
    setImporting(template.id);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/workouts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: template.name, exercises: template.exercises }),
      });
      if (res.ok) {
        haptic.success();
        Alert.alert('Treino Importado!', `"${template.name}" foi adicionado aos seus treinos.`, [
          { text: 'OK', onPress: () => router.replace('/(tabs)/workouts') },
        ]);
      } else if (await handleProGate(res, router)) {
        // handled
      } else {
        Alert.alert('Erro', 'Não foi possível importar o treino.');
      }
    } catch {
      Alert.alert('Erro', 'Falha de conexão.');
    }
    setImporting(null);
  };

  const goalLabel = (g: string) => g === 'hypertrophy' ? 'Hipertrofia' : g === 'strength' ? 'Força' : g === 'weight_loss' ? 'Emagrecer' : 'Resistência';
  const diffLabel = (d: string) => d === 'beginner' ? 'Iniciante' : d === 'intermediate' ? 'Intermediário' : 'Avançado';

  return (
    <SafeScreen>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.title}>Templates de Treino</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catRow} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
        {TEMPLATE_CATEGORIES.map(c => (
          <TouchableOpacity key={c.id} testID={`cat-${c.id}`} style={[styles.catPill, category === c.id && styles.catPillActive]} onPress={() => { haptic.light(); setCategory(c.id); }}>
            <Text style={styles.catEmoji}>{c.emoji}</Text>
            <Text style={[styles.catText, category === c.id && styles.catTextActive]}>{c.name}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 80 }}>
        <Text style={styles.subtitle}>{filtered.length} treinos {category === 'all' ? 'disponíveis' : 'nesta categoria'}</Text>

        {filtered.map(t => (
          <View key={t.id} style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={styles.cardName}>{t.name}</Text>
              {t.is_pro && (
                <View style={styles.proBadge}>
                  <Ionicons name="diamond" size={10} color="#000" />
                  <Text style={styles.proText}>PRO</Text>
                </View>
              )}
            </View>
            <Text style={styles.cardDesc}>{t.description}</Text>
            <View style={styles.metaRow}>
              <View style={styles.metaPill}><Text style={styles.metaText}>{diffLabel(t.difficulty)}</Text></View>
              <View style={styles.metaPill}><Text style={styles.metaText}>{goalLabel(t.goal)}</Text></View>
              <View style={styles.metaPill}><Text style={styles.metaText}>{t.duration_minutes}min</Text></View>
              <View style={styles.metaPill}><Text style={styles.metaText}>{t.exercises.length} ex.</Text></View>
            </View>
            <TouchableOpacity
              testID={`import-${t.id}`}
              style={[styles.importBtn, importing === t.id && { opacity: 0.5 }]}
              onPress={() => importTemplate(t)}
              disabled={importing === t.id}
            >
              <Ionicons name={t.is_pro && !isPro ? 'lock-closed' : 'add-circle'} size={16} color={t.is_pro && !isPro ? '#FFF' : '#000'} />
              <Text style={[styles.importText, t.is_pro && !isPro && { color: '#FFF' }]}>
                {importing === t.id ? 'Importando...' : t.is_pro && !isPro ? 'Desbloquear Pro' : 'Adicionar aos Meus Treinos'}
              </Text>
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#1F1F22' },
  backBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800', color: '#FFF' },
  catRow: { flexGrow: 0, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#1F1F22' },
  catPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A' },
  catPillActive: { backgroundColor: '#FFF', borderColor: '#FFF' },
  catEmoji: { fontSize: 14 },
  catText: { fontSize: 13, fontWeight: '600', color: '#A1A1AA' },
  catTextActive: { color: '#000' },
  subtitle: { fontSize: 12, color: '#71717A', marginBottom: 12, fontWeight: '600' },
  card: { backgroundColor: '#0A0A0A', borderRadius: 14, borderWidth: 1, borderColor: '#27272A', padding: 16, marginBottom: 12 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  cardName: { fontSize: 16, fontWeight: '800', color: '#FFF', flex: 1 },
  proBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#FBBF24', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  proText: { fontSize: 10, fontWeight: '900', color: '#000' },
  cardDesc: { fontSize: 13, color: '#A1A1AA', marginBottom: 10, lineHeight: 18 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  metaPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, backgroundColor: '#1F1F22' },
  metaText: { fontSize: 11, color: '#D4D4D8', fontWeight: '600' },
  importBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#FFF', paddingVertical: 12, borderRadius: 10 },
  importText: { fontSize: 14, fontWeight: '700', color: '#000' },
});
