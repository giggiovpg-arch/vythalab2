/**
 * VythaLab — Nutrição (premium visual).
 * Tabs (Resumo / Refeições / Nutrientes) · Hero card com anel multicolor ·
 * Distribuição de Macros · Grid RÁPIDO · Minhas Receitas · Refeições.
 */
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
  RefreshControl,
} from 'react-native';
import SafeScreen from '../../components/SafeScreen';
import { useState, useEffect, useCallback } from 'react';
import { useRouter, useLocalSearchParams } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import { handleProGate } from '../../lib/proGate';
import { useAuth } from '../../context/AuthContext';
import { ListSkeleton } from '../../components/Skeleton';
import { haptic } from '../../lib/haptic';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

const COLORS = {
  bg: '#000000',
  card: '#050505',
  border: '#1a1a1a',
  borderSoft: '#262626',
  text: '#FFFFFF',
  subtext: '#8f8f8f',
  green: '#16f5b0',
  blue: '#1f9bff',
  cyan: '#13b8ff',
  purple: '#a855f7',
  yellow: '#ffe600',
};

interface MealItem {
  name: string; calories: number; protein: number; carbs: number; fat: number;
}
interface Meal {
  meal_id: string; meal_type: string; items: MealItem[];
  total_calories: number; total_protein: number; total_carbs: number; total_fat: number;
  date: string;
}
interface DailyNutrition {
  date: string;
  totals: { calories: number; protein: number; carbs: number; fat: number };
  goals: { calories: number; protein: number; carbs: number; fat: number };
  meals: Meal[];
}
interface FrequentItem {
  name: string; calories: number; protein: number; carbs: number; fat: number; count: number;
}

const MEAL_TYPES = [
  { id: 'breakfast', label: 'Café', icon: 'cafe-outline' as const },
  { id: 'lunch', label: 'Almoço', icon: 'restaurant-outline' as const },
  { id: 'dinner', label: 'Jantar', icon: 'moon-outline' as const },
  { id: 'snack', label: 'Lanche', icon: 'fast-food-outline' as const },
];

export default function NutritionScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const isPro = !!user?.is_pro;
  const gatedPush = (route: string) => {
    if (isPro) router.push(route as any);
    else router.push('/paywall' as any);
  };
  const params = useLocalSearchParams<{ scannedItem?: string }>();
  const [tab, setTab] = useState<'resumo' | 'refeicoes' | 'nutrientes'>('resumo');
  const [goalsModalOpen, setGoalsModalOpen] = useState(false);
  const [goalsInput, setGoalsInput] = useState({ calories: '', protein: '', carbs: '', fat: '' });
  const [savingGoals, setSavingGoals] = useState(false);
  const [daily, setDaily] = useState<DailyNutrition | null>(null);
  const [frequent, setFrequent] = useState<FrequentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddMeal, setShowAddMeal] = useState(false);
  const [showAICalc, setShowAICalc] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedType, setSelectedType] = useState('lunch');
  const [mealItems, setMealItems] = useState<MealItem[]>([]);
  const [itemInput, setItemInput] = useState({ name: '', calories: '', protein: '', carbs: '', fat: '' });
  const [mealText, setMealText] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [calcResult, setCalcResult] = useState<any>(null);

  // ─── Handle scanned barcode item ──────────────────────────
  useEffect(() => {
    if (params.scannedItem) {
      try {
        const item = JSON.parse(params.scannedItem);
        const labelName = item.brand ? `${item.name} (${item.brand})` : item.name;
        setItemInput({
          name: `${labelName} — ${item.portion}g`,
          calories: String(item.calories || ''),
          protein: String(item.protein || ''),
          carbs: String(item.carbs || ''),
          fat: String(item.fat || ''),
        });
        setShowAddMeal(true);
        router.setParams({ scannedItem: undefined });
      } catch (e) { console.log('parse err', e); }
    }
  }, [params.scannedItem]);

  // ─── Fetch ─────────────────────────────────────────────
  const fetchDaily = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const today = new Date().toISOString().split('T')[0];
      const [dRes, fRes] = await Promise.all([
        fetch(`${BACKEND_URL}/api/nutrition/daily?date=${today}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${BACKEND_URL}/api/meals/frequent?limit=4`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (dRes.ok) setDaily(await dRes.json());
      if (fRes.ok) setFrequent(await fRes.json());
    } catch (e) { console.log(e); }
    setLoading(false);
  };

  useEffect(() => { fetchDaily(); }, []);

  // Open edit-goals modal and prefill with current goals.
  const openGoalsEditor = () => {
    const g = daily?.goals || { calories: 2000, protein: 150, carbs: 250, fat: 70 };
    setGoalsInput({
      calories: String(g.calories),
      protein: String(g.protein),
      carbs: String(g.carbs),
      fat: String(g.fat),
    });
    setGoalsModalOpen(true);
  };

  const saveGoals = async () => {
    const cal = parseInt(goalsInput.calories, 10);
    const p = parseInt(goalsInput.protein, 10);
    const c = parseInt(goalsInput.carbs, 10);
    const f = parseInt(goalsInput.fat, 10);
    if (!cal || cal < 800 || cal > 8000) {
      Alert.alert('Valor inválido', 'Calorias devem estar entre 800 e 8000.');
      return;
    }
    if (!p || !c || !f) {
      Alert.alert('Valor inválido', 'Macros devem ser maiores que zero.');
      return;
    }
    setSavingGoals(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/nutrition/goals`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ calories: cal, protein: p, carbs: c, fat: f }),
      });
      if (res.ok) {
        setGoalsModalOpen(false);
        await fetchDaily();
      } else {
        Alert.alert('Erro', 'Falha ao salvar metas.');
      }
    } catch { Alert.alert('Erro', 'Falha ao salvar metas.'); }
    setSavingGoals(false);
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchDaily();
    setRefreshing(false);
  }, []);

  // ─── Add Meal ──────────────────────────────────────────
  const addItem = () => {
    if (!itemInput.name.trim()) return;
    const item: MealItem = {
      name: itemInput.name,
      calories: parseFloat(itemInput.calories) || 0,
      protein: parseFloat(itemInput.protein) || 0,
      carbs: parseFloat(itemInput.carbs) || 0,
      fat: parseFloat(itemInput.fat) || 0,
    };
    setMealItems([...mealItems, item]);
    setItemInput({ name: '', calories: '', protein: '', carbs: '', fat: '' });
  };

  const saveMeal = async () => {
    if (mealItems.length === 0) {
      Alert.alert('Erro', 'Adicione pelo menos um item');
      return;
    }
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/meals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ meal_type: selectedType, items: mealItems }),
      });
      if (res.ok) {
        setShowAddMeal(false);
        setMealItems([]);
        fetchDaily();
      }
    } catch (e) { console.log(e); }
  };

  const deleteMeal = async (mealId: string) => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/meals/${mealId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      fetchDaily();
    } catch (e) { console.log(e); }
  };

  // ─── Repeat Yesterday ──────────────────────────────────
  const repeatYesterday = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const r = await fetch(`${BACKEND_URL}/api/meals/yesterday`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) {
        Alert.alert('Sem refeições', 'Você não registrou nada ontem.');
        return;
      }
      const yesterdayMeals: Meal[] = await r.json();
      if (!yesterdayMeals.length) {
        Alert.alert('Sem refeições', 'Você não registrou nada ontem.');
        return;
      }
      Alert.alert(
        'Repetir Ontem',
        `Vamos copiar ${yesterdayMeals.length} refeições de ontem para hoje?`,
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Copiar',
            onPress: async () => {
              for (const m of yesterdayMeals) {
                await fetch(`${BACKEND_URL}/api/meals`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                  body: JSON.stringify({ meal_type: m.meal_type, items: m.items }),
                });
              }
              fetchDaily();
            },
          },
        ],
      );
    } catch {}
  };

  // ─── Add Frequent Meal ────────────────────────────────
  const addFrequent = async (item: FrequentItem) => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/meals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          meal_type: 'snack',
          items: [{ name: item.name, calories: item.calories, protein: item.protein, carbs: item.carbs, fat: item.fat }],
        }),
      });
      fetchDaily();
    } catch {}
  };

  // ─── Photo AI ─────────────────────────────────────────
  const sendPhotoToAI = async (b64: string) => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/ai/photo-calories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        credentials: 'include',
        body: JSON.stringify({ image_base64: b64 }),
      });
      if (await handleProGate(res, router)) return;
      if (!res.ok) {
        Alert.alert('Erro', 'Falha ao analisar a foto.');
        return;
      }
      const data = await res.json();
      setItemInput({
        name: data.name || 'Refeição',
        calories: String(data.calories || ''),
        protein: String(data.protein || ''),
        carbs: String(data.carbs || ''),
        fat: String(data.fat || ''),
      });
      setShowAddMeal(true);
    } catch { Alert.alert('Erro', 'Falha de conexão'); }
  };

  const analyzeFoodPhoto = async () => {
    Alert.alert('Foto da refeição', 'Como você quer adicionar?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Galeria',
        onPress: async () => {
          const r = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.6, base64: true,
          });
          if (!r.canceled && r.assets?.[0]?.base64) await sendPhotoToAI(r.assets[0].base64);
        },
      },
      {
        text: 'Câmera',
        onPress: async () => {
          const r = await ImagePicker.launchCameraAsync({ quality: 0.6, base64: true });
          if (!r.canceled && r.assets?.[0]?.base64) await sendPhotoToAI(r.assets[0].base64);
        },
      },
    ]);
  };

  // ─── AI Calc Macros ────────────────────────────────────
  const calculateMealNutrients = async () => {
    if (!mealText.trim()) {
      Alert.alert('Erro', 'Descreva sua refeição');
      return;
    }
    setAiLoading(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/ai/calculate-meal-nutrients`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ingredients: mealText.split(/[\n,]/).map(i => i.trim()).filter(Boolean) }),
      });
      if (res.ok) setCalcResult(await res.json());
      else if (await handleProGate(res, router)) setShowAICalc(false);
      else Alert.alert('Erro', 'Falha ao calcular');
    } catch { Alert.alert('Erro', 'Falha de conexão'); }
    setAiLoading(false);
  };

  const logCalcAsMeal = async () => {
    if (!calcResult) return;
    try {
      const token = await AsyncStorage.getItem('session_token');
      const items = (calcResult.items || []).map((it: any) => ({
        name: it.name,
        calories: Math.round(it.calories || 0),
        protein: Math.round(it.protein || 0),
        carbs: Math.round(it.carbs || 0),
        fat: Math.round(it.fat || 0),
      }));
      const res = await fetch(`${BACKEND_URL}/api/meals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ meal_type: selectedType, items }),
      });
      if (res.ok) {
        Alert.alert('✅ Refeição registrada', `${calcResult.name || 'Refeição'} adicionada.`);
        setShowAICalc(false);
        setCalcResult(null);
        setMealText('');
        fetchDaily();
      }
    } catch { Alert.alert('Erro', 'Falha de conexão'); }
  };

  // ─── Derived ───────────────────────────────────────────
  const goals = daily?.goals || { calories: 2100, protein: 160, carbs: 210, fat: 70 };
  const totals = daily?.totals || { calories: 0, protein: 0, carbs: 0, fat: 0 };
  const calRemaining = Math.max(0, goals.calories - totals.calories);
  const calPct = Math.min(100, Math.round((totals.calories / Math.max(1, goals.calories)) * 100));
  const protPct = Math.min(100, Math.round((totals.protein / Math.max(1, goals.protein)) * 100));
  const carbsPct = Math.min(100, Math.round((totals.carbs / Math.max(1, goals.carbs)) * 100));
  const fatPct = Math.min(100, Math.round((totals.fat / Math.max(1, goals.fat)) * 100));

  // Macro distribution percentages (out of total kcal from macros)
  const protKcal = totals.protein * 4;
  const carbsKcal = totals.carbs * 4;
  const fatKcal = totals.fat * 9;
  const totalMacroKcal = Math.max(1, protKcal + carbsKcal + fatKcal);
  const protShare = Math.round((protKcal / totalMacroKcal) * 100);
  const carbsShare = Math.round((carbsKcal / totalMacroKcal) * 100);
  const fatShare = 100 - protShare - carbsShare;

  const mealLabel = (t: string) =>
    t === 'breakfast' ? 'Café' : t === 'lunch' ? 'Almoço' : t === 'dinner' ? 'Jantar' : 'Lanche';

  return (
    <SafeScreen>
      <ScrollView
        style={s.scroll}
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}
      >
        {/* HEADER */}
        <View style={s.header}>
          <Text style={s.headerTitle}>Nutrição</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity
              style={s.headerCircle}
              onPress={() => router.push('/scan-barcode')}
              testID="nut-scan"
            >
              <Ionicons name="scan-outline" size={22} color={COLORS.blue} />
            </TouchableOpacity>
            <TouchableOpacity
              style={s.headerCircle}
              onPress={() => { haptic.light(); setShowAddMeal(true); }}
              testID="nut-add"
            >
              <Ionicons name="add" size={24} color={COLORS.blue} />
            </TouchableOpacity>
          </View>
        </View>

        {/* MAIN CARD */}
        <View style={s.mainCard}>
          <LinearGradient
            colors={['rgba(0,255,170,0.06)', 'rgba(0,140,255,0.04)', 'rgba(0,0,0,0)']}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={{ padding: 18 }}>
            {/* Top row: meta + ring */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 14 }}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={s.metaLabel}>Meta diária</Text>
                  <TouchableOpacity
                    onPress={openGoalsEditor}
                    style={s.editMetaBtn}
                    testID="nut-edit-goals"
                  >
                    <Ionicons name="create-outline" size={12} color={COLORS.cyan} />
                    <Text style={s.editMetaText}>Editar</Text>
                  </TouchableOpacity>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', marginTop: 4 }}>
                  <Text style={s.metaValue}>{Math.round(totals.calories)}</Text>
                  <Text style={s.metaGoal}> / {goals.calories} kcal</Text>
                </View>

                {/* Progress */}
                <View style={s.progressBg}>
                  <LinearGradient
                    colors={[COLORS.green, COLORS.cyan]}
                    start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                    style={[s.progressFill, { width: `${calPct}%` }]}
                  />
                </View>
                <Text style={s.metaRemaining}>{calRemaining} kcal restantes</Text>
              </View>

              {/* Multi-color ring */}
              <View style={s.ringWrap}>
                <LinearGradient
                  colors={['#00ffb3', '#0ea5ff', '#a855f7', '#ffe600']}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                  style={s.ringOuter}
                >
                  <View style={s.ringInner}>
                    <Text style={s.ringPct}>{calPct}%</Text>
                    <Text style={s.ringSub}>da meta</Text>
                  </View>
                </LinearGradient>
              </View>
            </View>

            {/* Macros row */}
            <View style={s.macrosTop}>
              <MacroCol color={COLORS.green} label="PROTEÍNA" value={Math.round(totals.protein)} goal={goals.protein} pct={protPct} />
              <MacroCol color={COLORS.blue} label="CARBOS" value={Math.round(totals.carbs)} goal={goals.carbs} pct={carbsPct} />
              <MacroCol color={COLORS.purple} label="GORDURA" value={Math.round(totals.fat)} goal={goals.fat} pct={fatPct} />
            </View>
          </View>
        </View>

        {/* RÁPIDO */}
        <Text style={s.sectionLabel}>RÁPIDO</Text>
        <View style={s.quickGrid}>
          <QuickCard
            icon="repeat"
            iconColor={COLORS.green}
            title={'Repetir\nOntem'}
            onPress={repeatYesterday}
          />
          {frequent[0] ? (
            <QuickCard
              icon="restaurant"
              iconColor={COLORS.yellow}
              title={frequent[0].name.length > 18 ? frequent[0].name.slice(0, 18) + '…' : frequent[0].name}
              subtitle={`${frequent[0].count}x recente`}
              onPress={() => addFrequent(frequent[0])}
            />
          ) : (
            <QuickCard
              icon="sparkles"
              iconColor={COLORS.yellow}
              title={'Calcular\ncom IA'}
              onPress={() => setShowAICalc(true)}
            />
          )}
          <QuickCard
            icon="add"
            iconColor={COLORS.blue}
            title={'Adicionar\nalimento'}
            dashed
            onPress={() => setShowAddMeal(true)}
          />
          <QuickCard
            icon="barcode-outline"
            iconColor={COLORS.blue}
            title={'Escanear\ncódigo'}
            dashed
            onPress={() => router.push('/scan-barcode')}
          />
        </View>

        {/* PHOTO AI BANNER */}
        <TouchableOpacity
          style={s.photoBanner}
          onPress={analyzeFoodPhoto}
          activeOpacity={0.85}
        >
          <View style={[s.photoIcon, { backgroundColor: COLORS.purple + '22' }]}>
            <Ionicons name="camera" size={26} color={COLORS.purple} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.photoTitle}>Foto da Refeição (IA)</Text>
            <Text style={s.photoSub}>Tire uma foto e a IA calcula os macros automaticamente</Text>
          </View>
          <Ionicons name="chevron-forward" size={22} color={COLORS.purple} />
        </TouchableOpacity>

        {/* MINHAS RECEITAS */}
        <TouchableOpacity
          style={s.recipesCard}
          onPress={() => router.push('/my-recipes')}
          activeOpacity={0.85}
        >
          <LinearGradient
            colors={['rgba(255,230,0,0.08)', 'rgba(255,230,0,0.02)', 'transparent']}
            style={StyleSheet.absoluteFill}
          />
          <View style={{ padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={s.recipesIcon}>
              <Ionicons name="restaurant" size={26} color="#000" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.recipesTitle}>Minhas Receitas</Text>
              <Text style={s.recipesSub}>Cadastre suas comidas favoritas e registre com 1 toque</Text>
            </View>
            <Ionicons name="chevron-forward" size={22} color={COLORS.yellow} />
          </View>
        </TouchableOpacity>

        {/* COACH DE NUTRIÇÃO (entry points moved from Perfil) */}
        <View style={s.toolsCard}>
          <View style={s.toolsTitleRow}>
            <Ionicons name="flash" size={13} color={COLORS.green} />
            <Text style={s.toolsTitle}>Coach de Nutrição</Text>
          </View>
          <View style={s.toolsGrid}>
            <TouchableOpacity
              style={s.toolBtn}
              activeOpacity={0.8}
              onPress={() => gatedPush('/macro-calculator')}
              testID="nut-tool-calc"
            >
              <View style={[s.toolIcon, { backgroundColor: 'rgba(0,245,176,0.18)', borderColor: 'rgba(0,245,176,0.40)' }]}>
                <Ionicons name="calculator" size={16} color={COLORS.green} />
              </View>
              <Text style={s.toolLbl}>Calculadora</Text>
              {!isPro && <View style={s.toolPlusBadge}><Text style={s.toolPlusBadgeText}>+</Text></View>}
            </TouchableOpacity>
            <TouchableOpacity
              style={s.toolBtn}
              activeOpacity={0.8}
              onPress={() => gatedPush('/macros-coach')}
              testID="nut-tool-macros"
            >
              <View style={[s.toolIcon, { backgroundColor: 'rgba(167,139,250,0.18)', borderColor: 'rgba(167,139,250,0.40)' }]}>
                <Ionicons name="sparkles" size={16} color="#A78BFA" />
              </View>
              <Text style={s.toolLbl}>Macros AI</Text>
              {!isPro && <View style={s.toolPlusBadge}><Text style={s.toolPlusBadgeText}>+</Text></View>}
            </TouchableOpacity>
            <TouchableOpacity
              style={s.toolBtn}
              activeOpacity={0.8}
              onPress={() => gatedPush('/meal-planner')}
              testID="nut-tool-planner"
            >
              <View style={[s.toolIcon, { backgroundColor: 'rgba(0,229,255,0.18)', borderColor: 'rgba(0,229,255,0.40)' }]}>
                <Ionicons name="calendar" size={16} color="#00E5FF" />
              </View>
              <Text style={s.toolLbl}>Plano</Text>
              {!isPro && <View style={s.toolPlusBadge}><Text style={s.toolPlusBadgeText}>+</Text></View>}
            </TouchableOpacity>
            <TouchableOpacity
              style={s.toolBtn}
              activeOpacity={0.8}
              onPress={() => gatedPush('/tdee-recalc')}
              testID="nut-tool-tdee"
            >
              <View style={[s.toolIcon, { backgroundColor: 'rgba(251,191,36,0.18)', borderColor: 'rgba(251,191,36,0.40)' }]}>
                <Ionicons name="trending-up" size={16} color="#FBBF24" />
              </View>
              <Text style={s.toolLbl}>TDEE</Text>
              {!isPro && <View style={s.toolPlusBadge}><Text style={s.toolPlusBadgeText}>+</Text></View>}
            </TouchableOpacity>
            <TouchableOpacity
              style={s.toolBtn}
              activeOpacity={0.8}
              onPress={() => gatedPush('/recipe-generator')}
              testID="nut-tool-recipes"
            >
              <View style={[s.toolIcon, { backgroundColor: 'rgba(244,114,182,0.18)', borderColor: 'rgba(244,114,182,0.40)' }]}>
                <Ionicons name="bulb" size={16} color="#F472B6" />
              </View>
              <Text style={s.toolLbl}>Receitas</Text>
              {!isPro && <View style={s.toolPlusBadge}><Text style={s.toolPlusBadgeText}>+</Text></View>}
            </TouchableOpacity>
          </View>
        </View>

        {/* REFEIÇÕES DE HOJE */}
        <View style={s.todayHeader}>
          <Text style={s.todayTitle}>Refeições de Hoje</Text>
          {daily?.meals && daily.meals.length > 0 && (
            <TouchableOpacity onPress={() => setTab('refeicoes')}>
              <Text style={s.viewAll}>Ver todas</Text>
            </TouchableOpacity>
          )}
        </View>

        {loading && !daily ? (
          <ListSkeleton rows={2} height={92} />
        ) : !daily?.meals || daily.meals.length === 0 ? (
          <TouchableOpacity
            style={s.emptyMealCard}
            onPress={() => setShowAddMeal(true)}
            activeOpacity={0.85}
          >
            <View style={s.emptyMealIcon}>
              <Ionicons name="add" size={26} color={COLORS.blue} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.emptyMealTitle}>Nenhuma refeição registrada</Text>
              <Text style={s.emptyMealSub}>Adicione sua primeira refeição do dia!</Text>
            </View>
          </TouchableOpacity>
        ) : (
          daily.meals.map((meal) => (
            <View key={meal.meal_id} style={s.mealCard}>
              <View style={s.mealHeaderRow}>
                <Text style={s.mealLabel}>{mealLabel(meal.meal_type)}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text style={s.mealCal}>{Math.round(meal.total_calories)} kcal</Text>
                  <TouchableOpacity onPress={() => deleteMeal(meal.meal_id)}>
                    <Ionicons name="trash-outline" size={16} color="#EF4444" />
                  </TouchableOpacity>
                </View>
              </View>
              {meal.items.slice(0, 3).map((it, i) => (
                <Text key={i} style={s.mealItem}>• {it.name}</Text>
              ))}
              {meal.items.length > 3 && (
                <Text style={s.mealMore}>+{meal.items.length - 3} mais itens</Text>
              )}
            </View>
          ))
        )}
      </ScrollView>

      {/* ADD MEAL MODAL */}
      <Modal visible={showAddMeal} animationType="slide" presentationStyle="pageSheet">
        <SafeScreen includeBottom>
          <ScrollView contentContainerStyle={{ padding: 24 }}>
            <View style={s.modalHeader}>
              <TouchableOpacity onPress={() => setShowAddMeal(false)}>
                <Ionicons name="close" size={24} color="#FFF" />
              </TouchableOpacity>
              <Text style={s.modalTitle}>Nova Refeição</Text>
              <TouchableOpacity onPress={saveMeal} testID="save-meal-btn">
                <Text style={s.saveBtn}>Salvar</Text>
              </TouchableOpacity>
            </View>

            <Text style={s.modalLabel}>TIPO</Text>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
              {MEAL_TYPES.map((t) => (
                <TouchableOpacity
                  key={t.id}
                  onPress={() => setSelectedType(t.id)}
                  style={[s.typePill, selectedType === t.id && s.typePillActive]}
                >
                  <Ionicons name={t.icon} size={14} color={selectedType === t.id ? '#000' : COLORS.subtext} />
                  <Text style={[s.typeText, selectedType === t.id && { color: '#000', fontWeight: '900' }]}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={s.modalLabel}>ITENS ({mealItems.length})</Text>
            {mealItems.map((it, i) => (
              <View key={i} style={s.itemPreview}>
                <Text style={{ color: '#FFF', flex: 1 }}>{it.name}</Text>
                <Text style={{ color: COLORS.subtext }}>{it.calories} kcal</Text>
              </View>
            ))}

            <View style={{ marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: COLORS.border }}>
              <TextInput
                testID="meal-item-name"
                style={s.input}
                placeholder="Nome do alimento"
                placeholderTextColor={COLORS.subtext}
                value={itemInput.name}
                onChangeText={(t) => setItemInput({ ...itemInput, name: t })}
              />
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <TextInput style={[s.input, { flex: 1 }]} placeholder="Cal" placeholderTextColor={COLORS.subtext} keyboardType="numeric" value={itemInput.calories} onChangeText={(t) => setItemInput({ ...itemInput, calories: t })} />
                <TextInput style={[s.input, { flex: 1 }]} placeholder="Prot" placeholderTextColor={COLORS.subtext} keyboardType="numeric" value={itemInput.protein} onChangeText={(t) => setItemInput({ ...itemInput, protein: t })} />
                <TextInput style={[s.input, { flex: 1 }]} placeholder="Carb" placeholderTextColor={COLORS.subtext} keyboardType="numeric" value={itemInput.carbs} onChangeText={(t) => setItemInput({ ...itemInput, carbs: t })} />
                <TextInput style={[s.input, { flex: 1 }]} placeholder="Gord" placeholderTextColor={COLORS.subtext} keyboardType="numeric" value={itemInput.fat} onChangeText={(t) => setItemInput({ ...itemInput, fat: t })} />
              </View>
              <TouchableOpacity onPress={addItem} style={s.addItemBtn} testID="add-meal-item-btn">
                <Ionicons name="add" size={18} color="#000" />
                <Text style={{ color: '#000', fontWeight: '900' }}>Adicionar Item</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </SafeScreen>
      </Modal>

      {/* AI CALC MODAL */}
      <Modal visible={showAICalc} animationType="slide" presentationStyle="pageSheet">
        <SafeScreen includeBottom>
          <ScrollView contentContainerStyle={{ padding: 24 }} keyboardShouldPersistTaps="handled">
            <View style={s.modalHeader}>
              <TouchableOpacity onPress={() => { setShowAICalc(false); setCalcResult(null); setMealText(''); }}>
                <Ionicons name="close" size={24} color="#FFF" />
              </TouchableOpacity>
              <Text style={s.modalTitle}>Calcular Macros (IA)</Text>
              <View style={{ width: 24 }} />
            </View>

            {!calcResult ? (
              <>
                <Text style={s.modalLabel}>DESCREVA SUA REFEIÇÃO</Text>
                <TextInput
                  testID="meal-text-input"
                  style={[s.input, { minHeight: 120, textAlignVertical: 'top' }]}
                  placeholder={'Ex:\n200g de frango grelhado\n100g de arroz branco\n1 colher de azeite'}
                  placeholderTextColor={COLORS.subtext}
                  value={mealText}
                  onChangeText={setMealText}
                  multiline
                />
                <Text style={{ color: COLORS.subtext, fontSize: 11, marginTop: 6 }}>
                  💡 A IA calcula calorias e macros automaticamente.
                </Text>
                <TouchableOpacity
                  testID="calc-meal-btn"
                  onPress={calculateMealNutrients}
                  disabled={aiLoading}
                  style={[s.aiBigBtn, aiLoading && { opacity: 0.5 }]}
                >
                  <Ionicons name="sparkles" size={20} color="#000" />
                  <Text style={{ color: '#000', fontWeight: '900', fontSize: 15 }}>
                    {aiLoading ? 'Calculando...' : 'Calcular com IA'}
                  </Text>
                </TouchableOpacity>
              </>
            ) : (
              <View style={{ gap: 12 }}>
                <Text style={{ color: '#FFF', fontSize: 22, fontWeight: '900' }}>
                  {calcResult.name || 'Refeição'}
                </Text>
                <View style={s.totalsBox}>
                  <Text style={{ color: '#FFF', fontSize: 36, fontWeight: '900' }}>
                    {Math.round(calcResult.totals?.calories || 0)} kcal
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 6, marginTop: 12, alignSelf: 'stretch' }}>
                    <View style={[s.chip, { borderColor: COLORS.green }]}>
                      <Text style={{ color: COLORS.green, fontWeight: '900', fontSize: 16 }}>
                        {(calcResult.totals?.protein || 0).toFixed(1)}g
                      </Text>
                      <Text style={s.chipLabel}>PROTEÍNA</Text>
                    </View>
                    <View style={[s.chip, { borderColor: COLORS.blue }]}>
                      <Text style={{ color: COLORS.blue, fontWeight: '900', fontSize: 16 }}>
                        {(calcResult.totals?.carbs || 0).toFixed(1)}g
                      </Text>
                      <Text style={s.chipLabel}>CARBO</Text>
                    </View>
                    <View style={[s.chip, { borderColor: COLORS.purple }]}>
                      <Text style={{ color: COLORS.purple, fontWeight: '900', fontSize: 16 }}>
                        {(calcResult.totals?.fat || 0).toFixed(1)}g
                      </Text>
                      <Text style={s.chipLabel}>GORDURA</Text>
                    </View>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                  <TouchableOpacity onPress={() => setCalcResult(null)} style={s.ghostBtn}>
                    <Text style={{ color: COLORS.subtext, fontWeight: '800' }}>Refazer</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={logCalcAsMeal} style={s.primaryBtn} testID="log-calc-meal-btn">
                    <Ionicons name="checkmark-circle" size={16} color="#000" />
                    <Text style={{ color: '#000', fontWeight: '900' }}>Adicionar ao Diário</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ScrollView>
        </SafeScreen>
      </Modal>

      {/* EDIT GOALS MODAL */}
      <Modal visible={goalsModalOpen} transparent animationType="fade" onRequestClose={() => setGoalsModalOpen(false)}>
        <View style={s.goalsOverlay}>
          <View style={s.goalsCard}>
            <Text style={s.goalsTitle}>Editar Meta Diária</Text>
            <Text style={s.goalsSub}>Ajuste manual de calorias e macros.</Text>

            <View style={s.goalsRow}>
              <Text style={s.goalsLabel}>Calorias (kcal)</Text>
              <TextInput
                style={s.goalsInput}
                keyboardType="number-pad"
                value={goalsInput.calories}
                onChangeText={(v) => setGoalsInput({ ...goalsInput, calories: v })}
                placeholder="2000" placeholderTextColor="#52525B"
                testID="goals-input-calories"
              />
            </View>
            <View style={s.goalsRow}>
              <Text style={s.goalsLabel}>Proteína (g)</Text>
              <TextInput
                style={s.goalsInput} keyboardType="number-pad"
                value={goalsInput.protein}
                onChangeText={(v) => setGoalsInput({ ...goalsInput, protein: v })}
                placeholder="150" placeholderTextColor="#52525B"
                testID="goals-input-protein"
              />
            </View>
            <View style={s.goalsRow}>
              <Text style={s.goalsLabel}>Carboidratos (g)</Text>
              <TextInput
                style={s.goalsInput} keyboardType="number-pad"
                value={goalsInput.carbs}
                onChangeText={(v) => setGoalsInput({ ...goalsInput, carbs: v })}
                placeholder="250" placeholderTextColor="#52525B"
                testID="goals-input-carbs"
              />
            </View>
            <View style={s.goalsRow}>
              <Text style={s.goalsLabel}>Gordura (g)</Text>
              <TextInput
                style={s.goalsInput} keyboardType="number-pad"
                value={goalsInput.fat}
                onChangeText={(v) => setGoalsInput({ ...goalsInput, fat: v })}
                placeholder="70" placeholderTextColor="#52525B"
                testID="goals-input-fat"
              />
            </View>

            <Text style={s.goalsCalcHint}>
              💡 Não tem certeza? Use a Calculadora no Coach de Nutrição.
            </Text>

            <View style={s.goalsActions}>
              <TouchableOpacity
                onPress={() => setGoalsModalOpen(false)}
                style={s.goalsBtnCancel}
                testID="goals-cancel-btn"
              >
                <Text style={s.goalsBtnCancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={saveGoals}
                style={s.goalsBtnSave}
                disabled={savingGoals}
                testID="goals-save-btn"
              >
                <Text style={s.goalsBtnSaveText}>{savingGoals ? 'Salvando…' : 'Salvar'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeScreen>
  );
}

// ─── Sub-components ───────────────────────────────
function MacroCol({ color, label, value, goal, pct }: { color: string; label: string; value: number; goal: number; pct: number }) {
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
        <Text style={{ color: '#a7a7a7', fontSize: 11, fontWeight: '800' }}>{label}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 6 }}>
        <Text style={{ color: '#FFF', fontSize: 18, fontWeight: '900' }}>{value}</Text>
        <Text style={{ color: COLORS.subtext, fontSize: 12 }}> / {goal}g</Text>
      </View>
      <Text style={{ color, fontSize: 13, fontWeight: '900', marginTop: 2 }}>{pct}%</Text>
      <View style={{ height: 5, backgroundColor: COLORS.borderSoft, borderRadius: 3, overflow: 'hidden', marginTop: 6 }}>
        <View style={{ height: 5, backgroundColor: color, width: `${pct}%`, borderRadius: 3 }} />
      </View>
    </View>
  );
}

function QuickCard({
  icon, iconColor, title, subtitle, dashed, onPress,
}: {
  icon: any; iconColor: string; title: string; subtitle?: string; dashed?: boolean; onPress: () => void;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[
        s.quickCard,
        dashed
          ? { borderStyle: 'dashed', borderColor: '#2f2f2f' }
          : { borderColor: COLORS.border },
      ]}
    >
      <Ionicons name={icon} size={30} color={iconColor} />
      <Text style={s.quickTitle}>{title}</Text>
      {subtitle && <Text style={s.quickSub}>{subtitle}</Text>}
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: COLORS.bg },
  scrollContent: { padding: 18, paddingBottom: 40 },

  // HEADER
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, marginBottom: 18 },
  headerTitle: { color: '#FFF', fontSize: 32, fontWeight: '900', letterSpacing: -0.6 },
  headerCircle: {
    width: 50, height: 50, borderRadius: 25,
    borderWidth: 1, borderColor: COLORS.blue,
    backgroundColor: '#07111f',
    alignItems: 'center', justifyContent: 'center',
  },

  // TABS
  tabsRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 18, paddingHorizontal: 4 },
  tabBtn: { alignItems: 'center', flex: 1 },
  tabText: { color: COLORS.cyan, fontSize: 14, fontWeight: '800' },
  tabUnderline: { width: 80, height: 3, backgroundColor: COLORS.cyan, borderRadius: 2, marginTop: 8 },

  // MAIN CARD
  mainCard: {
    borderRadius: 24, borderWidth: 1, borderColor: COLORS.border,
    backgroundColor: COLORS.card, overflow: 'hidden', marginBottom: 14,
  },
  metaLabel: { color: COLORS.subtext, fontSize: 13, fontWeight: '600' },
  metaValue: { color: '#FFF', fontSize: 36, fontWeight: '900', letterSpacing: -1 },
  metaGoal: { color: '#8d8d8d', fontSize: 14, fontWeight: '500' },
  progressBg: {
    width: '100%', height: 10, backgroundColor: COLORS.borderSoft,
    borderRadius: 5, marginTop: 14, overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 5 },
  metaRemaining: { color: '#b0b0b0', fontSize: 13, marginTop: 8 },

  // RING
  ringWrap: { alignItems: 'center', justifyContent: 'center' },
  ringOuter: {
    width: 110, height: 110, borderRadius: 55,
    alignItems: 'center', justifyContent: 'center',
  },
  ringInner: {
    width: 92, height: 92, borderRadius: 46,
    backgroundColor: '#000',
    alignItems: 'center', justifyContent: 'center',
  },
  ringPct: { color: '#FFF', fontSize: 26, fontWeight: '900' },
  ringSub: { color: '#b0b0b0', fontSize: 11, marginTop: 2 },

  // MACROS
  macrosTop: {
    flexDirection: 'row', gap: 12,
    borderTopWidth: 1, borderTopColor: '#1d1d1d',
    marginTop: 18, paddingTop: 14,
  },

  // DISTRIBUTION
  distCard: {
    borderRadius: 24, borderWidth: 1, borderColor: COLORS.border,
    backgroundColor: COLORS.card, overflow: 'hidden', marginBottom: 18,
  },
  distTitle: { color: '#FFF', fontSize: 16, fontWeight: '900' },
  distBarBg: {
    width: '100%', height: 38, backgroundColor: '#1a1a1a',
    borderRadius: 999, overflow: 'hidden', marginTop: 16, flexDirection: 'row',
  },
  distSeg: { alignItems: 'center', justifyContent: 'center', minWidth: 30 },
  distSegText: { color: '#FFF', fontSize: 12, fontWeight: '900' },
  distLegend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14, flexWrap: 'wrap', gap: 4 },
  distLabel: { fontSize: 11, fontWeight: '700' },

  // RAPIDO
  sectionLabel: { color: COLORS.subtext, fontSize: 13, fontWeight: '900', marginBottom: 12, letterSpacing: 1 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 16 },
  quickCard: {
    width: '48.5%', height: 120, borderRadius: 18,
    borderWidth: 1.5, backgroundColor: COLORS.card,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 10, paddingHorizontal: 8,
  },
  quickTitle: {
    color: '#FFF', fontSize: 14, fontWeight: '900',
    textAlign: 'center', marginTop: 10,
  },
  quickSub: { color: COLORS.subtext, fontSize: 11, marginTop: 4 },

  // PHOTO BANNER
  photoBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    padding: 16, marginBottom: 14,
    borderRadius: 22, borderWidth: 1, borderColor: 'rgba(168,85,247,0.3)',
    backgroundColor: 'rgba(168,85,247,0.05)',
  },
  photoIcon: {
    width: 50, height: 50, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
  },
  photoTitle: { color: '#FFF', fontSize: 16, fontWeight: '900' },
  photoSub: { color: COLORS.subtext, fontSize: 12, marginTop: 2, lineHeight: 17 },

  // RECEITAS
  recipesCard: {
    borderRadius: 22, borderWidth: 1, borderColor: '#665700',
    backgroundColor: COLORS.card, overflow: 'hidden', marginBottom: 22,
  },
  recipesIcon: {
    width: 56, height: 56, borderRadius: 18,
    backgroundColor: COLORS.yellow,
    alignItems: 'center', justifyContent: 'center',
  },
  recipesTitle: { color: '#FFF', fontSize: 18, fontWeight: '900' },
  recipesSub: { color: '#c4c4c4', fontSize: 13, marginTop: 4, lineHeight: 18 },

  // REFEIÇÕES
  todayHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 12,
  },
  todayTitle: { color: '#FFF', fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  viewAll: { color: COLORS.blue, fontSize: 14, fontWeight: '800' },

  emptyMealCard: {
    borderRadius: 20, borderWidth: 1, borderColor: COLORS.border,
    backgroundColor: COLORS.card, padding: 16,
    flexDirection: 'row', alignItems: 'center', gap: 14,
  },
  emptyMealIcon: {
    width: 60, height: 60, borderRadius: 16,
    borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#2f2f2f',
    alignItems: 'center', justifyContent: 'center',
  },
  emptyMealTitle: { color: '#FFF', fontSize: 15, fontWeight: '900' },
  emptyMealSub: { color: COLORS.subtext, fontSize: 12, marginTop: 4 },

  mealCard: {
    backgroundColor: COLORS.card, borderRadius: 16, padding: 14,
    marginBottom: 8, borderWidth: 1, borderColor: COLORS.border,
  },
  mealHeaderRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 6,
  },
  mealLabel: { color: '#FFF', fontWeight: '900', fontSize: 14 },
  mealCal: { color: '#a1a1aa', fontSize: 12, fontWeight: '700' },
  mealItem: { color: COLORS.subtext, fontSize: 13, paddingVertical: 1 },
  mealMore: { color: COLORS.subtext, fontSize: 11, fontStyle: 'italic', marginTop: 4 },

  // MODAL
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 24,
  },
  modalTitle: { color: '#FFF', fontSize: 18, fontWeight: '900' },
  saveBtn: { color: COLORS.blue, fontSize: 16, fontWeight: '900' },
  modalLabel: { color: COLORS.subtext, fontSize: 12, fontWeight: '900', marginBottom: 8, letterSpacing: 0.5 },

  typePill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14,
    borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card,
  },
  typePillActive: { backgroundColor: '#FFF', borderColor: '#FFF' },
  typeText: { fontSize: 12, color: COLORS.subtext, fontWeight: '700' },

  itemPreview: {
    flexDirection: 'row', justifyContent: 'space-between',
    backgroundColor: '#121212', borderRadius: 10, padding: 12, marginBottom: 6,
  },
  input: {
    backgroundColor: COLORS.card, borderRadius: 12, padding: 14, fontSize: 14,
    color: '#FFF', borderWidth: 1, borderColor: COLORS.border, marginBottom: 8,
  },
  addItemBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: '#FFF', borderRadius: 12, paddingVertical: 12, marginTop: 6,
  },
  aiBigBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, backgroundColor: '#FFF', borderRadius: 16, paddingVertical: 16, marginTop: 22,
  },

  totalsBox: {
    backgroundColor: '#121214', borderRadius: 16, padding: 18,
    alignItems: 'center', borderWidth: 1, borderColor: '#FFF',
  },
  chip: {
    flex: 1, alignItems: 'center', paddingVertical: 10,
    borderRadius: 10, borderWidth: 1, backgroundColor: 'rgba(255,255,255,0.03)',
  },
  chipLabel: { color: COLORS.subtext, fontSize: 9, fontWeight: '900', marginTop: 3, letterSpacing: 0.5 },
  ghostBtn: {
    flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center',
    backgroundColor: '#121214', borderWidth: 1, borderColor: COLORS.border,
  },
  primaryBtn: {
    flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center',
    flexDirection: 'row', justifyContent: 'center', gap: 6,
    backgroundColor: COLORS.green,
  },

  // TOOLS card (entry points moved from Perfil)
  toolsCard: {
    marginHorizontal: 18, marginTop: 4, marginBottom: 18, padding: 14,
    backgroundColor: 'rgba(11,11,11,0.85)',
    borderWidth: 1, borderColor: 'rgba(0,245,176,0.18)',
    borderRadius: 18,
  },
  toolsTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  toolsTitle: { color: '#FFF', fontSize: 11, fontWeight: '800', letterSpacing: 1.3 },
  toolsGrid: { flexDirection: 'row', gap: 8 },
  toolBtn: {
    flex: 1, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)',
  },
  toolIcon: {
    width: 32, height: 32, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, marginBottom: 6,
  },
  toolLbl: { color: '#FFF', fontSize: 10, fontWeight: '700', letterSpacing: 0.2 },
  toolPlusBadge: {
    position: 'absolute', top: 4, right: 4,
    backgroundColor: '#FBBF24',
    minWidth: 16, height: 16,
    paddingHorizontal: 4,
    alignItems: 'center', justifyContent: 'center',
    borderRadius: 8,
  },
  toolPlusBadgeText: { color: '#000', fontSize: 11, fontWeight: '900', lineHeight: 12 },

  // EDIT META button
  editMetaBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(0,229,255,0.10)',
    borderWidth: 1, borderColor: 'rgba(0,229,255,0.30)',
  },
  editMetaText: { color: COLORS.cyan, fontSize: 10, fontWeight: '800' },

  // EDIT GOALS modal
  goalsOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', padding: 22 },
  goalsCard: {
    backgroundColor: '#0A0F1A', borderWidth: 1, borderColor: 'rgba(0,229,255,0.15)',
    borderRadius: 22, padding: 22,
  },
  goalsTitle: { color: '#FFF', fontSize: 19, fontWeight: '900' },
  goalsSub: { color: '#A1A1AA', fontSize: 12, marginTop: 4, marginBottom: 16 },
  goalsRow: { marginBottom: 12 },
  goalsLabel: { color: '#A1A1AA', fontSize: 11, fontWeight: '800', letterSpacing: 0.6, marginBottom: 6 },
  goalsInput: {
    color: '#FFF', fontSize: 16, fontWeight: '700',
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11,
  },
  goalsCalcHint: { color: '#71717A', fontSize: 11, fontStyle: 'italic', marginTop: 6, marginBottom: 4 },
  goalsActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  goalsBtnCancel: {
    flex: 1, paddingVertical: 12, borderRadius: 12,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)',
    alignItems: 'center',
  },
  goalsBtnCancelText: { color: '#A1A1AA', fontWeight: '800' },
  goalsBtnSave: {
    flex: 1, paddingVertical: 12, borderRadius: 12,
    backgroundColor: COLORS.green, alignItems: 'center',
  },
  goalsBtnSaveText: { color: '#000', fontWeight: '900' },
});
