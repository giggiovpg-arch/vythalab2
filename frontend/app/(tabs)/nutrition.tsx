import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Modal, Alert, RefreshControl, ActivityIndicator } from 'react-native';
import SafeScreen from '../../components/SafeScreen';
import { useState, useEffect, useCallback } from 'react';
import { useRouter, useLocalSearchParams } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { handleProGate } from '../../lib/proGate';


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
  const params = useLocalSearchParams<{ scannedItem?: string }>();
  const [daily, setDaily] = useState<DailyNutrition | null>(null);
  const [showAddMeal, setShowAddMeal] = useState(false);
  const [showAIRecipe, setShowAIRecipe] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedType, setSelectedType] = useState('lunch');
  const [mealItems, setMealItems] = useState<MealItem[]>([]);
  const [itemInput, setItemInput] = useState({ name: '', calories: '', protein: '', carbs: '', fat: '' });
  // AI recipe state
  const [ingredients, setIngredients] = useState('');
  const [targetProtein, setTargetProtein] = useState('30');
  const [aiLoading, setAiLoading] = useState(false);
  const [generatedRecipe, setGeneratedRecipe] = useState<any>(null);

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

  const generateRecipe = async () => {
    if (!ingredients.trim()) {
      Alert.alert('Erro', 'Adicione ingredientes');
      return;
    }
    setAiLoading(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/ai/generate-recipe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          ingredients: ingredients.split(',').map(i => i.trim()),
          target_protein: parseFloat(targetProtein) || 30,
        }),
      });
      if (res.ok) {
        setGeneratedRecipe(await res.json());
      } else if (await handleProGate(res, router)) {
        setShowAIRecipe(false);
      } else {
        Alert.alert('Erro', 'Falha ao gerar receita');
      }
    } catch (e) {
      Alert.alert('Erro', 'Falha na conexão');
    }
    setAiLoading(false);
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
        <TouchableOpacity testID="ai-recipe-btn" style={styles.aiBtn} onPress={() => setShowAIRecipe(true)}>
          <Ionicons name="sparkles" size={18} color="#000" />
        </TouchableOpacity>
        <TouchableOpacity testID="add-meal-btn" style={styles.addBtn} onPress={() => setShowAddMeal(true)}>
          <Ionicons name="add" size={22} color="#000" />
        </TouchableOpacity>
      </View>
    }>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}>

        {/* Macro Summary */}
        <View style={styles.macroCard}>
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

        {/* Meals List */}
        <Text style={styles.sectionTitle}>Refeições de Hoje</Text>
        {(!daily?.meals || daily.meals.length === 0) ? (
          <View style={styles.empty}>
            <Ionicons name="nutrition-outline" size={36} color="#27272A" />
            <Text style={styles.emptyText}>Nenhuma refeição registrada</Text>
          </View>
        ) : (
          daily.meals.map((meal) => (
            <View key={meal.meal_id} style={styles.mealCard}>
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
              <TouchableOpacity
                testID="ai-photo-btn"
                style={[styles.aiPhotoBtn, analyzingPhoto && { opacity: 0.6 }]}
                onPress={analyzeFoodPhoto}
                disabled={analyzingPhoto}
                activeOpacity={0.85}
              >
                {analyzingPhoto ? (
                  <ActivityIndicator color="#000" />
                ) : (
                  <>
                    <Ionicons name="camera" size={18} color="#000" />
                    <Text style={styles.aiPhotoText}>Foto com IA</Text>
                    <View style={styles.aiPhotoBadge}>
                      <Ionicons name="sparkles" size={9} color="#FFFFFF" />
                      <Text style={styles.aiPhotoBadgeText}>AI</Text>
                    </View>
                  </>
                )}
              </TouchableOpacity>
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

      {/* AI Recipe Modal */}
      <Modal visible={showAIRecipe} animationType="slide" presentationStyle="pageSheet">
        <SafeScreen includeBottom>
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => { setShowAIRecipe(false); setGeneratedRecipe(null); }}>
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>
              <Text style={styles.modalTitle}>Receita com IA</Text>
              <View style={{ width: 24 }} />
            </View>

            {!generatedRecipe ? (
              <>
                <Text style={styles.sectionLabel}>Ingredientes (separados por vírgula)</Text>
                <TextInput testID="recipe-ingredients-input" style={[styles.input, { height: 80 }]} placeholder="frango, arroz, brócolis..." placeholderTextColor="#71717A" value={ingredients} onChangeText={setIngredients} multiline />
                <Text style={styles.sectionLabel}>Meta de proteína (g)</Text>
                <TextInput style={styles.input} placeholder="30" placeholderTextColor="#71717A" keyboardType="numeric" value={targetProtein} onChangeText={setTargetProtein} />
                <TouchableOpacity testID="generate-recipe-btn" style={[styles.generateBtn, aiLoading && { opacity: 0.5 }]} onPress={generateRecipe} disabled={aiLoading}>
                  <Ionicons name="sparkles" size={20} color="#000" />
                  <Text style={styles.generateBtnText}>{aiLoading ? 'Gerando...' : 'Gerar Receita'}</Text>
                </TouchableOpacity>
              </>
            ) : (
              <View style={styles.recipeResult}>
                <Text style={styles.recipeName}>{generatedRecipe.name}</Text>
                <Text style={styles.recipePrepTime}>{generatedRecipe.prep_time}</Text>
                <View style={styles.recipeNutrition}>
                  <Text style={styles.recipeNutText}>{generatedRecipe.nutrition?.calories} kcal</Text>
                  <Text style={styles.recipeNutText}>{generatedRecipe.nutrition?.protein}g prot</Text>
                  <Text style={styles.recipeNutText}>{generatedRecipe.nutrition?.carbs}g carb</Text>
                  <Text style={styles.recipeNutText}>{generatedRecipe.nutrition?.fat}g gord</Text>
                </View>
                <Text style={styles.recipeSubTitle}>Ingredientes:</Text>
                {generatedRecipe.ingredients?.map((ing: any, i: number) => (
                  <Text key={i} style={styles.recipeItem}>• {ing.name} — {ing.amount}</Text>
                ))}
                <Text style={styles.recipeSubTitle}>Preparo:</Text>
                {generatedRecipe.instructions?.map((step: string, i: number) => (
                  <Text key={i} style={styles.recipeStep}>{i + 1}. {step}</Text>
                ))}
              </View>
            )}
          </ScrollView>
        </SafeScreen>
      </Modal>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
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
  recipePrepTime: { fontSize: 13, color: '#71717A' },
  recipeNutrition: { flexDirection: 'row', gap: 12, marginVertical: 12, flexWrap: 'wrap' },
  recipeNutText: { fontSize: 13, color: '#A1A1AA', backgroundColor: '#121212', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  recipeSubTitle: { fontSize: 15, fontWeight: '700', color: '#FFFFFF', marginTop: 12 },
  recipeItem: { fontSize: 14, color: '#A1A1AA', paddingVertical: 2 },
  recipeStep: { fontSize: 14, color: '#A1A1AA', paddingVertical: 3 },
});
