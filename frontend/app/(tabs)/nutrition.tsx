import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Modal, Alert, RefreshControl, ActivityIndicator } from 'react-native';
import SafeScreen from '../../components/SafeScreen';
import { useState, useEffect, useCallback } from 'react';
import { useRouter, useLocalSearchParams } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { handleProGate } from '../../lib/proGate';
import { ListSkeleton, Skeleton } from '../../components/Skeleton';
import FrequentMealsBar from '../../components/FrequentMealsBar';
import { useTheme } from '../../context/ThemeContext';
import { haptic } from '../../lib/haptic';


const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface MealItem {
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

interface Meal {
  meal_id: string;
  meal_type: string;
  items: MealItem[];
  total_calories: number;
  total_protein: number;
  total_carbs: number;
  total_fat: number;
  date: string;
}

interface DailyNutrition {
  date: string;
  totals: { calories: number; protein: number; carbs: number; fat: number };
  goals: { calories: number; protein: number; carbs: number; fat: number };
  meals: Meal[];
}

export default function NutritionScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const cardTheme = { backgroundColor: theme.bgCard, borderColor: theme.borderColor };
  const params = useLocalSearchParams<{ scannedItem?: string }>();
  const [daily, setDaily] = useState<DailyNutrition | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAddMeal, setShowAddMeal] = useState(false);
  const [showAICalc, setShowAICalc] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedType, setSelectedType] = useState('lunch');
  const [mealItems, setMealItems] = useState<MealItem[]>([]);
  const [itemInput, setItemInput] = useState({ name: '', calories: '', protein: '', carbs: '', fat: '' });
  // AI meal nutrient calculator state
  const [mealText, setMealText] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [calcResult, setCalcResult] = useState<any>(null);

  // Handle scanned barcode item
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
        // Clear param so re-render doesn't re-trigger
        router.setParams({ scannedItem: undefined });
      } catch (e) {
        console.log('parse scannedItem err', e);
      }
    }
  }, [params.scannedItem]);

  const fetchDaily = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const today = new Date().toISOString().split('T')[0];
      const res = await fetch(`${BACKEND_URL}/api/nutrition/daily?date=${today}`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (res.ok) setDaily(await res.json());
    } catch (e) { console.log(e); }
    setLoading(false);
  };

  useEffect(() => { fetchDaily(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchDaily();
    setRefreshing(false);
  }, []);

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

  const [analyzingPhoto, setAnalyzingPhoto] = useState(false);
  const analyzeFoodPhoto = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        const cam = await ImagePicker.requestCameraPermissionsAsync();
        if (!cam.granted) {
          Alert.alert('Permissão', 'Precisamos acessar suas fotos ou câmera.');
          return;
        }
      }
      Alert.alert(
        'Foto da refeição',
        'Como você quer adicionar a foto?',
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Galeria',
            onPress: async () => {
              const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ImagePicker.MediaTypeOptions.Images,
                quality: 0.6,
                base64: true,
                allowsEditing: false,
              });
              if (!result.canceled && result.assets?.[0]?.base64) {
                await sendPhotoToAI(result.assets[0].base64);
              }
            },
          },
          {
            text: 'Câmera',
            onPress: async () => {
              const result = await ImagePicker.launchCameraAsync({
                quality: 0.6,
                base64: true,
                allowsEditing: false,
              });
              if (!result.canceled && result.assets?.[0]?.base64) {
                await sendPhotoToAI(result.assets[0].base64);
              }
            },
          },
        ],
      );
    } catch (e) {
      console.log('photo err', e);
      Alert.alert('Erro', 'Falha ao acessar a foto');
    }
  };

  const sendPhotoToAI = async (b64: string) => {
    setAnalyzingPhoto(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/ai/photo-calories`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({ image_base64: b64 }),
      });
      if (await handleProGate(res, router)) return;
      if (res.status === 400) {
        const data = await res.json().catch(() => ({}));
        if (data?.detail === 'NOT_FOOD') {
          Alert.alert('Hmm', 'Não consegui identificar comida nessa foto. Tente outra.');
          return;
        }
      }
      if (!res.ok) {
        Alert.alert('Erro', 'Falha ao analisar a foto. Tente novamente.');
        return;
      }
      const data = await res.json();
      // Pre-fill item input with AI estimate; user can adjust before adding
      setItemInput({
        name: data.name || 'Refeição',
        calories: String(data.calories || ''),
        protein: String(data.protein || ''),
        carbs: String(data.carbs || ''),
        fat: String(data.fat || ''),
      });
      Alert.alert(
        '✨ Análise pronta',
        `${data.name}\n\nConfiança: ${data.confidence === 'high' ? 'alta' : data.confidence === 'medium' ? 'média' : 'baixa'}\n\nValores foram preenchidos no formulário. Ajuste se necessário antes de adicionar.`,
      );
    } catch (e) {
      console.log('AI photo err', e);
      Alert.alert('Erro', 'Falha de conexão. Tente novamente.');
    } finally {
      setAnalyzingPhoto(false);
    }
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
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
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
        headers: { 'Authorization': `Bearer ${token}` },
      });
      fetchDaily();
    } catch (e) { console.log(e); }
  };

  const calculateMealNutrients = async () => {
    if (!mealText.trim()) {
      Alert.alert('Erro', 'Descreva sua refeição (ex: 200g de frango + 100g de arroz)');
      return;
    }
    setAiLoading(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/ai/calculate-meal-nutrients`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          ingredients: mealText.split(/[\n,]/).map(i => i.trim()).filter(Boolean),
        }),
      });
      if (res.ok) {
        setCalcResult(await res.json());
      } else if (await handleProGate(res, router)) {
        setShowAICalc(false);
      } else {
        Alert.alert('Erro', 'Falha ao calcular nutrientes');
      }
    } catch (e) {
      Alert.alert('Erro', 'Falha na conexão');
    }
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
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          meal_type: selectedType,
          items,
        }),
      });
      if (res.ok) {
        Alert.alert('✅ Refeição registrada', `${calcResult.name || 'Refeição'} adicionada ao seu diário.`);
        setShowAICalc(false);
        setCalcResult(null);
        setMealText('');
        fetchDaily();
      } else {
        Alert.alert('Erro', 'Falha ao salvar refeição');
      }
    } catch (e) {
      Alert.alert('Erro', 'Falha de conexão');
    }
  };

  const mealTypes = [
    { id: 'breakfast', label: 'Café', icon: 'cafe-outline' as const },
    { id: 'lunch', label: 'Almoço', icon: 'restaurant-outline' as const },
    { id: 'dinner', label: 'Jantar', icon: 'moon-outline' as const },
    { id: 'snack', label: 'Lanche', icon: 'fast-food-outline' as const },
  ];

  const caloriePercent = daily ? Math.min((daily.totals.calories / daily.goals.calories) * 100, 100) : 0;
  const proteinPercent = daily ? Math.min((daily.totals.protein / daily.goals.protein) * 100, 100) : 0;
  const carbsPercent = daily ? Math.min((daily.totals.carbs / daily.goals.carbs) * 100, 100) : 0;
  const fatPercent = daily ? Math.min((daily.totals.fat / daily.goals.fat) * 100, 100) : 0;

  return (
    <SafeScreen title="Nutrição" headerRight={
      <View style={styles.headerActions}>
        <TouchableOpacity testID="scan-barcode-btn" style={styles.headerIconBtn} onPress={() => router.push('/scan-barcode')}>
          <Ionicons name="barcode-outline" size={20} color="#FFFFFF" />
        </TouchableOpacity>
        <TouchableOpacity testID="ai-meal-calc-btn" style={[styles.aiBtn, { backgroundColor: theme.accent }]} onPress={() => setShowAICalc(true)}>
          <Ionicons name="sparkles" size={18} color="#000" />
        </TouchableOpacity>
        <TouchableOpacity testID="add-meal-btn" style={[styles.addBtn, { backgroundColor: theme.accent }]} onPress={() => setShowAddMeal(true)}>
          <Ionicons name="add" size={22} color="#000" />
        </TouchableOpacity>
      </View>
    }>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}>

        {/* Macro Summary */}
        <View style={[styles.macroCard, cardTheme]}>
          <View style={styles.calorieHeader}>
            <Text style={styles.calorieValue}>{Math.round(daily?.totals.calories || 0)}</Text>
            <Text style={styles.calorieGoal}>/ {daily?.goals.calories || 2000} kcal</Text>
          </View>
          <View style={styles.progressBarBg}>
            <View style={[styles.progressBarFill, { width: `${caloriePercent}%` }]} />
          </View>

          <View style={styles.macrosRow}>
            <View style={styles.macroCol}>
              <Text style={styles.macroLabel}>Proteína</Text>
              <Text style={styles.macroVal}>{Math.round(daily?.totals.protein || 0)}g</Text>
              <View style={styles.miniBarBg}><View style={[styles.miniBarFill, { width: `${proteinPercent}%` }]} /></View>
            </View>
            <View style={styles.macroCol}>
              <Text style={styles.macroLabel}>Carbos</Text>
              <Text style={styles.macroVal}>{Math.round(daily?.totals.carbs || 0)}g</Text>
              <View style={styles.miniBarBg}><View style={[styles.miniBarFill, { width: `${carbsPercent}%` }]} /></View>
            </View>
            <View style={styles.macroCol}>
              <Text style={styles.macroLabel}>Gordura</Text>
              <Text style={styles.macroVal}>{Math.round(daily?.totals.fat || 0)}g</Text>
              <View style={styles.miniBarBg}><View style={[styles.miniBarFill, { width: `${fatPercent}%` }]} /></View>
            </View>
          </View>
        </View>

        {/* Quick Add: Frequent Meals */}
        <FrequentMealsBar onAdd={async (item, mealType) => {
          try {
            const token = await AsyncStorage.getItem('session_token');
            await fetch(`${BACKEND_URL}/api/meals`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({ meal_type: mealType, items: [item] }),
            });
            fetchDaily();
          } catch {}
        }} />

        {/* Minhas Receitas — quick access */}
        <TouchableOpacity
          testID="my-recipes-cta"
          style={styles.myRecipesCta}
          onPress={() => router.push('/my-recipes')}
          activeOpacity={0.85}
        >
          <View style={styles.myRecipesIcon}>
            <Ionicons name="bookmark" size={20} color="#000" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.myRecipesTitle}>Minhas Receitas</Text>
            <Text style={styles.myRecipesSub}>Cadastre suas comidas favoritas e registre com 1 toque</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#71717A" />
        </TouchableOpacity>

        {/* Meals List */}
        <Text style={styles.sectionTitle}>Refeições de Hoje</Text>
        {loading && !daily ? (
          <ListSkeleton rows={3} height={92} />
        ) : (!daily?.meals || daily.meals.length === 0) ? (
          <View style={styles.empty}>
            <Ionicons name="nutrition-outline" size={36} color="#27272A" />
            <Text style={styles.emptyText}>Nenhuma refeição registrada</Text>
          </View>
        ) : (
          daily.meals.map((meal) => (
            <View key={meal.meal_id} style={[styles.mealCard, cardTheme]}>
              <View style={styles.mealHeader}>
                <Text style={styles.mealType}>{meal.meal_type === 'breakfast' ? 'Café' : meal.meal_type === 'lunch' ? 'Almoço' : meal.meal_type === 'dinner' ? 'Jantar' : 'Lanche'}</Text>
                <View style={styles.mealHeaderRight}>
                  <Text style={styles.mealCal}>{Math.round(meal.total_calories)} kcal</Text>
                  <TouchableOpacity testID={`delete-meal-${meal.meal_id}`} onPress={() => deleteMeal(meal.meal_id)}>
                    <Ionicons name="trash-outline" size={16} color="#EF4444" />
                  </TouchableOpacity>
                </View>
              </View>
              {meal.items.map((item, i) => (
                <Text key={i} style={styles.mealItemText}>• {item.name}</Text>
              ))}
            </View>
          ))
        )}
      </ScrollView>

      {/* Add Meal Modal */}
      <Modal visible={showAddMeal} animationType="slide" presentationStyle="pageSheet">
        <SafeScreen includeBottom>
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setShowAddMeal(false)}>
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>
              <Text style={styles.modalTitle}>Nova Refeição</Text>
              <TouchableOpacity testID="save-meal-btn" onPress={saveMeal}>
                <Text style={styles.saveText}>Salvar</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.sectionLabel}>Tipo</Text>
            <View style={styles.typeRow}>
              {mealTypes.map((t) => (
                <TouchableOpacity key={t.id} style={[styles.typePill, selectedType === t.id && styles.typePillActive]} onPress={() => setSelectedType(t.id)}>
                  <Ionicons name={t.icon} size={16} color={selectedType === t.id ? '#000' : '#A1A1AA'} />
                  <Text style={[styles.typeText, selectedType === t.id && styles.typeTextActive]}>{t.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.sectionLabel}>Itens ({mealItems.length})</Text>
            {mealItems.map((item, i) => (
              <View key={i} style={styles.mealItemRow}>
                <Text style={styles.mealItemName}>{item.name}</Text>
                <Text style={styles.mealItemCal}>{item.calories} kcal</Text>
              </View>
            ))}

            <View style={styles.addSection}>
              <TextInput testID="meal-item-name" style={styles.input} placeholder="Nome do alimento" placeholderTextColor="#71717A" value={itemInput.name} onChangeText={(t) => setItemInput({ ...itemInput, name: t })} />
              <View style={styles.row4}>
                <TextInput style={[styles.input, styles.flex1]} placeholder="Cal" placeholderTextColor="#71717A" keyboardType="numeric" value={itemInput.calories} onChangeText={(t) => setItemInput({ ...itemInput, calories: t })} />
                <TextInput style={[styles.input, styles.flex1]} placeholder="Prot" placeholderTextColor="#71717A" keyboardType="numeric" value={itemInput.protein} onChangeText={(t) => setItemInput({ ...itemInput, protein: t })} />
                <TextInput style={[styles.input, styles.flex1]} placeholder="Carb" placeholderTextColor="#71717A" keyboardType="numeric" value={itemInput.carbs} onChangeText={(t) => setItemInput({ ...itemInput, carbs: t })} />
                <TextInput style={[styles.input, styles.flex1]} placeholder="Gord" placeholderTextColor="#71717A" keyboardType="numeric" value={itemInput.fat} onChangeText={(t) => setItemInput({ ...itemInput, fat: t })} />
              </View>
              <TouchableOpacity testID="add-meal-item-btn" style={styles.addItemBtn} onPress={addItem}>
                <Ionicons name="add" size={18} color="#000" />
                <Text style={styles.addItemBtnText}>Adicionar Item</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </SafeScreen>
      </Modal>

      {/* AI Meal Nutrient Calculator Modal */}
      <Modal visible={showAICalc} animationType="slide" presentationStyle="pageSheet">
        <SafeScreen includeBottom>
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => { setShowAICalc(false); setCalcResult(null); setMealText(''); }}>
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>
              <Text style={styles.modalTitle}>Calcular Macros (IA)</Text>
              <View style={{ width: 24 }} />
            </View>

            {!calcResult ? (
              <>
                <Text style={styles.sectionLabel}>Descreva sua refeição</Text>
                <TextInput
                  testID="meal-text-input"
                  style={[styles.input, { minHeight: 110, textAlignVertical: 'top' }]}
                  placeholder={'Ex:\n200g de frango grelhado\n100g de arroz branco\n1 colher de azeite'}
                  placeholderTextColor="#52525B"
                  value={mealText}
                  onChangeText={setMealText}
                  multiline
                />
                <Text style={styles.hintText}>
                  💡 Inclua quantidades (gramas, colheres, xícaras). A IA calcula calorias e macros automaticamente.
                </Text>

                {/* Meal type selector */}
                <Text style={[styles.sectionLabel, { marginTop: 12 }]}>Tipo de refeição</Text>
                <View style={styles.mealTypesRow}>
                  {mealTypes.map((mt) => (
                    <TouchableOpacity
                      key={mt.id}
                      onPress={() => setSelectedType(mt.id)}
                      style={[styles.mealTypePill, selectedType === mt.id && styles.mealTypePillActive]}
                    >
                      <Ionicons name={mt.icon} size={14} color={selectedType === mt.id ? '#000' : '#A1A1AA'} />
                      <Text style={[styles.mealTypeText, selectedType === mt.id && styles.mealTypeTextActive]}>{mt.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity testID="calc-meal-btn" style={[styles.generateBtn, aiLoading && { opacity: 0.5 }]} onPress={calculateMealNutrients} disabled={aiLoading}>
                  <Ionicons name="sparkles" size={20} color="#000" />
                  <Text style={styles.generateBtnText}>{aiLoading ? 'Calculando...' : 'Calcular com IA'}</Text>
                </TouchableOpacity>
              </>
            ) : (
              <View style={styles.calcResult}>
                <Text style={styles.recipeName}>{calcResult.name || 'Refeição'}</Text>
                {calcResult.notes && <Text style={styles.recipePrepTime}>{calcResult.notes}</Text>}

                {/* Totals — big card */}
                <View style={styles.totalsCard}>
                  <Text style={styles.totalsCalories}>{Math.round(calcResult.totals?.calories || 0)} kcal</Text>
                  <View style={styles.totalsMacros}>
                    <View style={[styles.totalsChip, { backgroundColor: '#0E1B33', borderColor: '#3B82F660' }]}>
                      <Text style={[styles.totalsChipValue, { color: '#60A5FA' }]}>{(calcResult.totals?.protein || 0).toFixed(1)}g</Text>
                      <Text style={styles.totalsChipLabel}>PROTEÍNA</Text>
                    </View>
                    <View style={[styles.totalsChip, { backgroundColor: '#33270A', borderColor: '#FACC1560' }]}>
                      <Text style={[styles.totalsChipValue, { color: '#FACC15' }]}>{(calcResult.totals?.carbs || 0).toFixed(1)}g</Text>
                      <Text style={styles.totalsChipLabel}>CARBO</Text>
                    </View>
                    <View style={[styles.totalsChip, { backgroundColor: '#330F25', borderColor: '#F472B660' }]}>
                      <Text style={[styles.totalsChipValue, { color: '#F472B6' }]}>{(calcResult.totals?.fat || 0).toFixed(1)}g</Text>
                      <Text style={styles.totalsChipLabel}>GORDURA</Text>
                    </View>
                  </View>
                </View>

                {/* Items breakdown */}
                {calcResult.items?.length > 0 && (
                  <>
                    <Text style={styles.recipeSubTitle}>Itens detectados</Text>
                    {calcResult.items.map((item: any, i: number) => (
                      <View key={i} style={styles.calcItemRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.calcItemName} numberOfLines={2}>{item.name}</Text>
                          <Text style={styles.calcItemMacros}>
                            P {item.protein}g · C {item.carbs}g · G {item.fat}g
                          </Text>
                        </View>
                        <Text style={styles.calcItemKcal}>{Math.round(item.calories)}</Text>
                      </View>
                    ))}
                  </>
                )}

                <View style={styles.calcActionsRow}>
                  <TouchableOpacity onPress={() => setCalcResult(null)} style={[styles.calcActionBtn, styles.calcActionGhost]}>
                    <Text style={styles.calcActionGhostText}>Refazer</Text>
                  </TouchableOpacity>
                  <TouchableOpacity testID="log-calc-meal-btn" onPress={logCalcAsMeal} style={[styles.calcActionBtn, styles.calcActionPrimary]}>
                    <Ionicons name="checkmark-circle" size={16} color="#000" />
                    <Text style={styles.calcActionPrimaryText}>Adicionar ao Diário</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ScrollView>
        </SafeScreen>
      </Modal>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  myRecipesCta: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: '#0a0a0a', borderColor: 'rgba(255,212,0,0.3)', borderWidth: 1, borderRadius: 14, marginVertical: 6 },
  myRecipesIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#FFD400', alignItems: 'center', justifyContent: 'center' },
  myRecipesTitle: { color: '#FFF', fontSize: 14, fontWeight: '900' },
  myRecipesSub: { color: '#A1A1AA', fontSize: 11, fontWeight: '600', marginTop: 2 },

  container: { flex: 1, backgroundColor: '#000000' },
  scroll: { flex: 1 },
  scrollContent: { padding: 24, paddingBottom: 100 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  title: { fontSize: 28, fontWeight: '900', color: '#FFFFFF', letterSpacing: -0.5 },
  headerActions: { flexDirection: 'row', gap: 8 },
  aiBtn: { backgroundColor: '#FFFFFF', borderRadius: 20, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerIconBtn: { backgroundColor: '#1F1F22', borderRadius: 20, width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#27272A' },
  addBtn: { backgroundColor: '#FFFFFF', borderRadius: 20, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  macroCard: { backgroundColor: '#0A0A0A', borderRadius: 16, padding: 20, marginBottom: 24, borderWidth: 1, borderColor: '#27272A' },
  calorieHeader: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginBottom: 12 },
  calorieValue: { fontSize: 32, fontWeight: '900', color: '#FFFFFF' },
  calorieGoal: { fontSize: 14, color: '#71717A' },
  progressBarBg: { height: 8, backgroundColor: '#27272A', borderRadius: 4, overflow: 'hidden', marginBottom: 16 },
  progressBarFill: { height: 8, backgroundColor: '#FFFFFF', borderRadius: 4 },
  macrosRow: { flexDirection: 'row', gap: 12 },
  macroCol: { flex: 1, gap: 4 },
  macroLabel: { fontSize: 11, color: '#71717A', textTransform: 'uppercase', letterSpacing: 0.5 },
  macroVal: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  miniBarBg: { height: 4, backgroundColor: '#27272A', borderRadius: 2, overflow: 'hidden', marginTop: 4 },
  miniBarFill: { height: 4, backgroundColor: '#FFFFFF', borderRadius: 2 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#FFFFFF', marginBottom: 12 },
  empty: { alignItems: 'center', paddingVertical: 40, gap: 8 },
  emptyText: { fontSize: 14, color: '#71717A' },
  mealCard: { backgroundColor: '#0A0A0A', borderRadius: 12, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: '#27272A' },
  mealHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  mealHeaderRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mealType: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  mealCal: { fontSize: 12, color: '#A1A1AA' },
  mealItemText: { fontSize: 13, color: '#71717A', paddingVertical: 1 },
  modalContainer: { flex: 1, backgroundColor: '#000000' },
  modalScroll: { flex: 1 },
  modalContent: { padding: 24 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#FFFFFF' },
  saveText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  sectionLabel: { fontSize: 13, fontWeight: '600', color: '#A1A1AA', marginBottom: 8, marginTop: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
  typeRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  typePill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A' },
  typePillActive: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  typeText: { fontSize: 13, color: '#A1A1AA', fontWeight: '500' },
  typeTextActive: { color: '#000000', fontWeight: '700' },
  input: { backgroundColor: '#0A0A0A', borderRadius: 12, padding: 14, fontSize: 15, color: '#FFFFFF', borderWidth: 1, borderColor: '#27272A', marginBottom: 10 },
  flex1: { flex: 1 },
  row4: { flexDirection: 'row', gap: 6 },
  mealItemRow: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#121212', borderRadius: 10, padding: 12, marginBottom: 6 },
  mealItemName: { fontSize: 14, color: '#FFFFFF', fontWeight: '500' },
  mealItemCal: { fontSize: 12, color: '#71717A' },
  addSection: { marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#27272A' },
  addItemBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#FFFFFF', borderRadius: 10, paddingVertical: 12, marginTop: 4 },
  aiPhotoBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FFD400', borderRadius: 10, paddingVertical: 12, marginBottom: 10, borderWidth: 1, borderColor: '#FFD400' },
  aiPhotoText: { color: '#000000', fontSize: 14, fontWeight: '900', letterSpacing: 0.3 },
  aiPhotoBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#000000', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5, gap: 2 },
  aiPhotoBadgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900' },
  addItemBtnText: { fontSize: 14, fontWeight: '700', color: '#000000' },
  generateBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FFFFFF', borderRadius: 50, paddingVertical: 16, marginTop: 24 },
  generateBtnText: { fontSize: 16, fontWeight: '700', color: '#000000' },
  recipeResult: { gap: 8 },
  recipeName: { fontSize: 22, fontWeight: '800', color: '#FFFFFF' },
  // AI meal calc result
  hintText: { color: '#71717A', fontSize: 11, marginTop: 6, lineHeight: 16 },
  mealTypesRow: { flexDirection: 'row', gap: 6, marginTop: 8, marginBottom: 4, flexWrap: 'wrap' },
  mealTypePill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A' },
  mealTypePillActive: { backgroundColor: '#FFF', borderColor: '#FFF' },
  mealTypeText: { color: '#A1A1AA', fontSize: 11, fontWeight: '700' },
  mealTypeTextActive: { color: '#000' },
  calcResult: { gap: 10 },
  totalsCard: { backgroundColor: '#121214', borderRadius: 16, padding: 18, marginTop: 8, alignItems: 'center', borderWidth: 1, borderColor: '#FFF' },
  totalsCalories: { fontSize: 36, fontWeight: '900', color: '#FFF', letterSpacing: -1 },
  totalsMacros: { flexDirection: 'row', gap: 6, marginTop: 12, alignSelf: 'stretch' },
  totalsChip: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
  totalsChipValue: { fontSize: 16, fontWeight: '900' },
  totalsChipLabel: { color: '#A1A1AA', fontSize: 8, fontWeight: '900', marginTop: 3, letterSpacing: 0.5 },
  calcItemRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#121214', borderRadius: 10, padding: 12, gap: 10, borderWidth: 1, borderColor: '#27272A', marginBottom: 6 },
  calcItemName: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  calcItemMacros: { color: '#71717A', fontSize: 11, marginTop: 3 },
  calcItemKcal: { color: '#FFD400', fontSize: 14, fontWeight: '900' },
  calcActionsRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  calcActionBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 6 },
  calcActionGhost: { backgroundColor: '#121214', borderWidth: 1, borderColor: '#27272A' },
  calcActionGhostText: { color: '#A1A1AA', fontSize: 13, fontWeight: '800' },
  calcActionPrimary: { backgroundColor: '#22C55E' },
  calcActionPrimaryText: { color: '#000', fontSize: 13, fontWeight: '900' },
  recipePrepTime: { fontSize: 13, color: '#71717A' },
  recipeNutrition: { flexDirection: 'row', gap: 12, marginVertical: 12, flexWrap: 'wrap' },
  recipeNutText: { fontSize: 13, color: '#A1A1AA', backgroundColor: '#121212', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  recipeSubTitle: { fontSize: 15, fontWeight: '700', color: '#FFFFFF', marginTop: 12 },
  recipeItem: { fontSize: 14, color: '#A1A1AA', paddingVertical: 2 },
  recipeStep: { fontSize: 14, color: '#A1A1AA', paddingVertical: 3 },
});
