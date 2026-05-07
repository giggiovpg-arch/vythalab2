import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, TextInput, Modal } from 'react-native';
import { useState, useEffect } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SafeScreen from '../components/SafeScreen';
import { handleProGate } from '../lib/proGate';
import { haptic } from '../lib/haptic';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;
const DAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const MEAL_TYPES = [
  { id: 'breakfast', label: 'Café' },
  { id: 'lunch', label: 'Almoço' },
  { id: 'snack', label: 'Lanche' },
  { id: 'dinner', label: 'Jantar' },
];

interface MealItem { name: string; from_recipe?: string; calories?: number; protein?: number; carbs?: number; fat?: number; }
interface DayMeals { [key: string]: MealItem[] }
interface SavedRecipe {
  recipe_id: string;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  serving: string;
}

export default function MealPlannerScreen() {
  const router = useRouter();
  const [planData, setPlanData] = useState<{ [day: number]: DayMeals }>({});
  const [editing, setEditing] = useState<{ day: number; mealType: string } | null>(null);
  const [input, setInput] = useState('');
  const [shoppingOpen, setShoppingOpen] = useState(false);
  const [shoppingList, setShoppingList] = useState<string[]>([]);
  const [savedPlans, setSavedPlans] = useState<any[]>([]);
  const [planName, setPlanName] = useState('Plano Semanal');
  const [myRecipes, setMyRecipes] = useState<SavedRecipe[]>([]);
  const [recipeSearch, setRecipeSearch] = useState('');

  useEffect(() => {
    fetchPlans();
    fetchMyRecipes();
  }, []);

  const fetchMyRecipes = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const r = await fetch(`${BACKEND_URL}/api/recipes`, { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) {
        const j = await r.json();
        setMyRecipes(j.recipes || []);
      }
    } catch {}
  };

  const fetchPlans = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const r = await fetch(`${BACKEND_URL}/api/meal-plans`, { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) setSavedPlans(await r.json());
    } catch {}
  };

  const addItem = () => {
    if (!input.trim() || !editing) return;
    haptic.light();
    const dayData = planData[editing.day] || {};
    const items = dayData[editing.mealType] || [];
    setPlanData({
      ...planData,
      [editing.day]: { ...dayData, [editing.mealType]: [...items, { name: input.trim() }] },
    });
    setInput('');
  };

  const addRecipeToSlot = (recipe: SavedRecipe) => {
    if (!editing) return;
    haptic.success();
    const dayData = planData[editing.day] || {};
    const items = dayData[editing.mealType] || [];
    const newItem: MealItem = {
      name: recipe.name,
      from_recipe: recipe.recipe_id,
      calories: recipe.calories,
      protein: recipe.protein,
      carbs: recipe.carbs,
      fat: recipe.fat,
    };
    setPlanData({
      ...planData,
      [editing.day]: { ...dayData, [editing.mealType]: [...items, newItem] },
    });
    setEditing(null);
    setRecipeSearch('');
  };

  const removeItem = (day: number, mealType: string, idx: number) => {
    const dayData = planData[day] || {};
    const items = (dayData[mealType] || []).filter((_, i) => i !== idx);
    setPlanData({ ...planData, [day]: { ...dayData, [mealType]: items } });
  };

  const generateShopping = () => {
    const counter: { [k: string]: number } = {};
    Object.values(planData).forEach(day => {
      Object.values(day).forEach(items => items.forEach(it => {
        counter[it.name] = (counter[it.name] || 0) + 1;
      }));
    });
    const list = Object.entries(counter).sort((a, b) => b[1] - a[1]).map(([name, count]) => `${name}${count > 1 ? ` (×${count})` : ''}`);
    setShoppingList(list);
    setShoppingOpen(true);
    haptic.success();
  };

  const savePlan = async () => {
    haptic.light();
    try {
      const today = new Date();
      const monday = new Date(today);
      monday.setDate(today.getDate() - today.getDay() + 1);
      const days = DAYS.map((_, idx) => {
        const d = new Date(monday);
        d.setDate(monday.getDate() + idx);
        const dayMeals = planData[idx] || {};
        return {
          date: d.toISOString().split('T')[0],
          meals: Object.entries(dayMeals).map(([type, items]) => ({ type, items })),
        };
      });
      const token = await AsyncStorage.getItem('session_token');
      const r = await fetch(`${BACKEND_URL}/api/meal-plans`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: planName, week_start: monday.toISOString().split('T')[0], days }),
      });
      if (r.ok) {
        haptic.success();
        Alert.alert('Salvo!', 'Plano semanal salvo com sucesso.');
        fetchPlans();
      } else if (r.status === 403) {
        const j = await r.json().catch(() => ({}));
        if (j.detail === 'PRO_ONLY') {
          Alert.alert('Recurso Pro', 'O Planejador Semanal é exclusivo do FitKeep Pro.', [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Ver Pro', onPress: () => router.push('/paywall') },
          ]);
        } else {
          Alert.alert('Erro', 'Acesso negado.');
        }
      } else {
        Alert.alert('Erro', 'Falha ao salvar plano.');
      }
    } catch {
      Alert.alert('Erro', 'Falha de conexão.');
    }
  };

  const totalItems = Object.values(planData).reduce((s, d) => s + Object.values(d).reduce((ss, items) => ss + items.length, 0), 0);

  return (
    <SafeScreen>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color="#FFF" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Planejador Semanal</Text>
          <Text style={styles.subtitle}>{totalItems} refeições planejadas</Text>
        </View>
        <View style={styles.proBadge}><Text style={styles.proText}>PRO</Text></View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 100 }}>
        <TextInput style={styles.nameInput} placeholder="Nome do plano" placeholderTextColor="#52525B" value={planName} onChangeText={setPlanName} />

        {DAYS.map((day, idx) => {
          const dayData = planData[idx] || {};
          return (
            <View key={idx} style={styles.dayCard}>
              <Text style={styles.dayName}>{day}</Text>
              {MEAL_TYPES.map(mt => {
                const items = dayData[mt.id] || [];
                return (
                  <View key={mt.id} style={styles.mealRow}>
                    <View style={styles.mealHead}>
                      <Text style={styles.mealLabel}>{mt.label}</Text>
                      <TouchableOpacity testID={`add-${idx}-${mt.id}`} onPress={() => { setEditing({ day: idx, mealType: mt.id }); setInput(''); }}>
                        <Ionicons name="add-circle" size={20} color="#FFF" />
                      </TouchableOpacity>
                    </View>
                    {items.length > 0 && items.map((it, i) => (
                      <TouchableOpacity key={i} style={styles.itemPill} onPress={() => removeItem(idx, mt.id, i)}>
                        <Text style={styles.itemText}>{it.name}</Text>
                        <Ionicons name="close" size={11} color="#A1A1AA" />
                      </TouchableOpacity>
                    ))}
                  </View>
                );
              })}
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity testID="shopping-list-btn" style={styles.btnSecondary} onPress={generateShopping}>
          <Ionicons name="cart" size={16} color="#FFF" />
          <Text style={styles.btnSecondaryText}>Lista</Text>
        </TouchableOpacity>
        <TouchableOpacity testID="save-plan-btn" style={styles.btnPrimary} onPress={savePlan}>
          <Ionicons name="save" size={16} color="#000" />
          <Text style={styles.btnPrimaryText}>Salvar Plano</Text>
        </TouchableOpacity>
      </View>

      {/* Add Item Modal */}
      <Modal visible={!!editing} animationType="slide" transparent onRequestClose={() => { setEditing(null); setRecipeSearch(''); }}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: '90%' }]}>
            <Text style={styles.modalTitle}>Adicionar Refeição</Text>
            <Text style={styles.modalSub}>{editing && DAYS[editing.day]} — {editing && MEAL_TYPES.find(m => m.id === editing.mealType)?.label}</Text>

            {/* Picker: My Recipes */}
            {myRecipes.length > 0 && (
              <View style={styles.pickerSection}>
                <View style={styles.pickerHead}>
                  <Ionicons name="bookmark" size={14} color="#FFD400" />
                  <Text style={styles.pickerTitle}>Minhas Receitas</Text>
                  <Text style={styles.pickerCount}>{myRecipes.length}</Text>
                </View>
                <View style={styles.searchBox}>
                  <Ionicons name="search" size={14} color="#71717A" style={{ marginLeft: 10 }} />
                  <TextInput
                    testID="recipe-picker-search"
                    style={styles.searchInputPlanner}
                    placeholder="Buscar receita..."
                    placeholderTextColor="#52525B"
                    value={recipeSearch}
                    onChangeText={setRecipeSearch}
                  />
                </View>
                <ScrollView style={{ maxHeight: 180 }} keyboardShouldPersistTaps="handled">
                  {myRecipes
                    .filter(r => !recipeSearch.trim() || r.name.toLowerCase().includes(recipeSearch.toLowerCase().trim()))
                    .map((r) => (
                      <TouchableOpacity
                        key={r.recipe_id}
                        testID={`pick-recipe-${r.recipe_id}`}
                        style={styles.recipePick}
                        onPress={() => addRecipeToSlot(r)}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={styles.recipePickName}>{r.name}</Text>
                          <Text style={styles.recipePickMacros}>
                            {r.calories} kcal · P {r.protein}g · C {r.carbs}g · G {r.fat}g
                          </Text>
                        </View>
                        <View style={styles.recipePickAdd}>
                          <Ionicons name="add" size={16} color="#000" />
                        </View>
                      </TouchableOpacity>
                    ))}
                </ScrollView>
                <TouchableOpacity testID="manage-recipes-link" onPress={() => { setEditing(null); router.push('/my-recipes'); }} style={styles.manageRecipes}>
                  <Ionicons name="settings-outline" size={12} color="#A1A1AA" />
                  <Text style={styles.manageRecipesText}>Gerenciar Minhas Receitas</Text>
                </TouchableOpacity>
              </View>
            )}

            {myRecipes.length === 0 && (
              <TouchableOpacity testID="empty-recipes-link" style={styles.emptyRecipesBox} onPress={() => { setEditing(null); router.push('/my-recipes'); }}>
                <Ionicons name="bookmark-outline" size={18} color="#FFD400" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.emptyRecipesTitle}>Cadastre Minhas Receitas</Text>
                  <Text style={styles.emptyRecipesSub}>Salve refeições com macros para reusar aqui</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="#71717A" />
              </TouchableOpacity>
            )}

            {/* Manual entry */}
            <Text style={styles.orSep}>— ou digite manualmente —</Text>
            <TextInput
              testID="meal-input"
              style={styles.input}
              placeholder="Ex: Frango grelhado com arroz"
              placeholderTextColor="#52525B"
              value={input}
              onChangeText={setInput}
              onSubmitEditing={addItem}
            />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <TouchableOpacity style={[styles.btnSecondary, { flex: 1 }]} onPress={() => { setEditing(null); setRecipeSearch(''); }}>
                <Text style={styles.btnSecondaryText}>Fechar</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="add-meal-confirm" style={[styles.btnPrimary, { flex: 1 }]} onPress={addItem}>
                <Text style={styles.btnPrimaryText}>Adicionar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Shopping List Modal */}
      <Modal visible={shoppingOpen} animationType="slide" transparent onRequestClose={() => setShoppingOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>🛒 Lista de Compras</Text>
            <Text style={styles.modalSub}>{shoppingList.length} itens</Text>
            <ScrollView style={{ maxHeight: 320, marginTop: 8 }}>
              {shoppingList.length === 0 ? (
                <Text style={{ color: '#A1A1AA', textAlign: 'center', padding: 20 }}>Adicione refeições ao plano primeiro.</Text>
              ) : (
                shoppingList.map((item, i) => (
                  <View key={i} style={styles.shopItem}>
                    <Ionicons name="checkmark-circle-outline" size={18} color="#10B981" />
                    <Text style={styles.shopItemText}>{item}</Text>
                  </View>
                ))
              )}
            </ScrollView>
            <TouchableOpacity style={[styles.btnPrimary, { marginTop: 12 }]} onPress={() => setShoppingOpen(false)}>
              <Text style={styles.btnPrimaryText}>Fechar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  pickerSection: { marginTop: 12, marginBottom: 8 },
  pickerHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  pickerTitle: { color: '#FFD400', fontSize: 11, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.5, flex: 1 },
  pickerCount: { color: '#71717A', fontSize: 10, fontWeight: '700' },
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#000', borderColor: '#27272A', borderWidth: 1, borderRadius: 10, marginBottom: 6 },
  searchInputPlanner: { flex: 1, color: '#FFF', fontSize: 13, paddingHorizontal: 10, paddingVertical: 10, fontWeight: '500' },
  recipePick: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#0a0a0a', borderColor: '#1F1F22', borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 4 },
  recipePickName: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  recipePickMacros: { color: '#A1A1AA', fontSize: 10, fontWeight: '600', marginTop: 2 },
  recipePickAdd: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#FFD400', alignItems: 'center', justifyContent: 'center' },
  manageRecipes: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 6, padding: 4 },
  manageRecipesText: { color: '#A1A1AA', fontSize: 10, fontWeight: '700' },
  emptyRecipesBox: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, backgroundColor: '#1a1a0a', borderColor: 'rgba(255,212,0,0.3)', borderWidth: 1, borderRadius: 10, marginTop: 12, marginBottom: 4 },
  emptyRecipesTitle: { color: '#FFF', fontSize: 13, fontWeight: '800' },
  emptyRecipesSub: { color: '#A1A1AA', fontSize: 11, fontWeight: '600', marginTop: 2 },
  orSep: { color: '#52525B', fontSize: 10, fontWeight: '700', textAlign: 'center', textTransform: 'uppercase', letterSpacing: 0.5, marginVertical: 8 },

  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderBottomWidth: 1, borderBottomColor: '#1F1F22' },
  backBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800', color: '#FFF' },
  subtitle: { fontSize: 11, color: '#A1A1AA', marginTop: 2 },
  proBadge: { backgroundColor: '#FBBF24', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  proText: { fontSize: 10, fontWeight: '900', color: '#000' },
  nameInput: { backgroundColor: '#0A0A0A', borderRadius: 10, padding: 12, color: '#FFF', fontSize: 14, borderWidth: 1, borderColor: '#27272A', marginBottom: 16 },
  dayCard: { backgroundColor: '#0A0A0A', borderRadius: 14, borderWidth: 1, borderColor: '#27272A', padding: 14, marginBottom: 12 },
  dayName: { fontSize: 14, fontWeight: '900', color: '#FFF', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 1 },
  mealRow: { marginBottom: 10 },
  mealHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  mealLabel: { fontSize: 12, color: '#A1A1AA', fontWeight: '600' },
  itemPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#1F1F22', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, marginTop: 4 },
  itemText: { flex: 1, fontSize: 12, color: '#FFF' },
  footer: { flexDirection: 'row', gap: 8, padding: 16, borderTopWidth: 1, borderTopColor: '#1F1F22' },
  btnSecondary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10, borderWidth: 1, borderColor: '#27272A' },
  btnSecondaryText: { fontSize: 13, fontWeight: '700', color: '#FFF' },
  btnPrimary: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#FFF', paddingVertical: 12, borderRadius: 10 },
  btnPrimaryText: { fontSize: 13, fontWeight: '800', color: '#000' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#0A0A0A', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, borderTopWidth: 1, borderColor: '#27272A' },
  modalTitle: { fontSize: 18, fontWeight: '900', color: '#FFF', marginBottom: 4 },
  modalSub: { fontSize: 12, color: '#A1A1AA', marginBottom: 12 },
  input: { backgroundColor: '#000', borderRadius: 10, padding: 14, color: '#FFF', fontSize: 14, borderWidth: 1, borderColor: '#27272A' },
  shopItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#1F1F22' },
  shopItemText: { fontSize: 14, color: '#FFF', fontWeight: '500' },
});
