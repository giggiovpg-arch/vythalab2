import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, TextInput, Modal, ActivityIndicator, Platform, KeyboardAvoidingView } from 'react-native';
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SafeScreen from '../components/SafeScreen';
import { handleProGate } from '../lib/proGate';
import { haptic } from '../lib/haptic';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

const DAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const DAYS_LONG = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const MEAL_TYPES = [
  { id: 'breakfast', label: 'Café da Manhã', emoji: '🌅' },
  { id: 'snack', label: 'Lanche', emoji: '🥪' },
  { id: 'lunch', label: 'Almoço', emoji: '🍽️' },
  { id: 'dinner', label: 'Jantar', emoji: '🌙' },
  { id: 'pre_workout', label: 'Pré-treino', emoji: '⚡' },
  { id: 'post_workout', label: 'Pós-treino', emoji: '💪' },
];

interface SlotItem {
  slot_id: string;
  name: string;
  recipe_id?: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  serving?: string;
}

interface SavedRecipe {
  recipe_id: string;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  serving: string;
}

type Plan = { [day: string]: { [mealType: string]: SlotItem[] } };

export default function MealPlannerScreen() {
  const router = useRouter();
  const todayIdx = (() => { const d = new Date().getDay(); return d === 0 ? 6 : d - 1; })(); // 0=Mon..6=Sun
  const [activeDay, setActiveDay] = useState<number>(todayIdx);
  const [plan, setPlan] = useState<Plan>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pickerSlot, setPickerSlot] = useState<{ day: number; meal: string } | null>(null);
  const [recipes, setRecipes] = useState<SavedRecipe[]>([]);
  const [search, setSearch] = useState('');
  const [loggedToday, setLoggedToday] = useState<{ [slot_id: string]: string }>({}); // slot_id -> meal_id
  const [busySlot, setBusySlot] = useState<string | null>(null);

  const todayDate = new Date().toISOString().slice(0, 10);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const t = await AsyncStorage.getItem('session_token');
      const headers = { Authorization: `Bearer ${t}` };
      const [pRes, rRes, lRes] = await Promise.all([
        fetch(`${BACKEND_URL}/api/meal-planner`, { headers }),
        fetch(`${BACKEND_URL}/api/recipes`, { headers }),
        fetch(`${BACKEND_URL}/api/meal-planner/logged-today?date=${todayDate}`, { headers }),
      ]);
      if (pRes.ok) {
        const j = await pRes.json();
        setPlan(j.plan || {});
      }
      if (rRes.ok) {
        const j = await rRes.json();
        setRecipes(j.recipes || []);
      }
      if (lRes.ok) {
        const j = await lRes.json();
        setLoggedToday(j || {});
      }
    } catch (e) {
      console.log('planner fetch error', e);
    }
    setLoading(false);
  }, [todayDate]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const persistPlan = async (newPlan: Plan) => {
    setPlan(newPlan);
    setSaving(true);
    try {
      const t = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/meal-planner`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
        body: JSON.stringify({ plan: newPlan }),
      });
    } catch {}
    setSaving(false);
  };

  const openPicker = (day: number, meal: string) => {
    haptic.light();
    setSearch('');
    setPickerSlot({ day, meal });
  };

  const addRecipeToSlot = async (recipe: SavedRecipe) => {
    if (!pickerSlot) return;
    const { day, meal } = pickerSlot;
    const slot_id = `s_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const newItem: SlotItem = {
      slot_id,
      name: recipe.name,
      recipe_id: recipe.recipe_id,
      calories: recipe.calories,
      protein: recipe.protein,
      carbs: recipe.carbs,
      fat: recipe.fat,
      serving: recipe.serving,
    };
    const dayKey = String(day);
    const current = plan[dayKey]?.[meal] || [];
    const updated: Plan = {
      ...plan,
      [dayKey]: { ...(plan[dayKey] || {}), [meal]: [...current, newItem] },
    };
    haptic.success();
    setPickerSlot(null);
    await persistPlan(updated);
  };

  const deleteSlotItem = (day: number, meal: string, slot_id: string) => {
    Alert.alert('Remover refeição?', 'Esta refeição será removida do planejamento.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Remover',
        style: 'destructive',
        onPress: async () => {
          haptic.medium();
          const dayKey = String(day);
          const current = plan[dayKey]?.[meal] || [];
          const filtered = current.filter((it) => it.slot_id !== slot_id);
          const updated: Plan = {
            ...plan,
            [dayKey]: { ...(plan[dayKey] || {}), [meal]: filtered },
          };
          // If it was logged today, also try to remove the meal log
          const mealId = loggedToday[slot_id];
          if (mealId) {
            try {
              const t = await AsyncStorage.getItem('session_token');
              await fetch(`${BACKEND_URL}/api/meals/${mealId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${t}` } });
              const newLogged = { ...loggedToday };
              delete newLogged[slot_id];
              setLoggedToday(newLogged);
            } catch {}
          }
          await persistPlan(updated);
        },
      },
    ]);
  };

  const toggleSlotChecked = async (item: SlotItem, mealType: string) => {
    const isLogged = !!loggedToday[item.slot_id];
    setBusySlot(item.slot_id);
    try {
      const t = await AsyncStorage.getItem('session_token');
      if (isLogged) {
        // uncheck → delete meal
        const mealId = loggedToday[item.slot_id];
        await fetch(`${BACKEND_URL}/api/meals/${mealId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${t}` } });
        const next = { ...loggedToday };
        delete next[item.slot_id];
        setLoggedToday(next);
        haptic.light();
      } else {
        // check → log meal for today
        const r = await fetch(`${BACKEND_URL}/api/meal-planner/log`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
          body: JSON.stringify({
            slot_id: item.slot_id,
            name: item.name,
            meal_type: mealType,
            calories: item.calories,
            protein: item.protein,
            carbs: item.carbs,
            fat: item.fat,
            serving: item.serving,
            recipe_id: item.recipe_id,
            date: todayDate,
          }),
        });
        if (r.ok) {
          const j = await r.json();
          setLoggedToday((prev) => ({ ...prev, [item.slot_id]: j.meal_id }));
          haptic.success();
        } else {
          Alert.alert('Erro', 'Não foi possível registrar.');
        }
      }
    } catch {
      Alert.alert('Erro', 'Falha de conexão.');
    }
    setBusySlot(null);
  };

  const dayTotals = (dayIdx: number) => {
    const day = plan[String(dayIdx)] || {};
    let cal = 0, pro = 0, car = 0, fat = 0;
    Object.values(day).forEach((items) => {
      (items || []).forEach((it) => { cal += it.calories || 0; pro += it.protein || 0; car += it.carbs || 0; fat += it.fat || 0; });
    });
    return { cal: Math.round(cal), pro: Math.round(pro), car: Math.round(car), fat: Math.round(fat) };
  };

  const filteredRecipes = search.trim() ? recipes.filter((r) => r.name.toLowerCase().includes(search.toLowerCase())) : recipes;
  const totals = dayTotals(activeDay);

  return (
    <SafeScreen>
      <View style={styles.header}>
        <TouchableOpacity testID="planner-back" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color="#FFF" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Meal Planner</Text>
          <Text style={styles.subtitle}>Planejamento semanal fixo</Text>
        </View>
        {saving && <ActivityIndicator size="small" color="#FFD400" />}
      </View>

      {/* Day tabs */}
      <View style={styles.dayTabs}>
        {DAYS.map((d, i) => (
          <TouchableOpacity
            key={i}
            testID={`day-tab-${i}`}
            onPress={() => { haptic.light(); setActiveDay(i); }}
            style={[styles.dayTab, activeDay === i && styles.dayTabActive]}
          >
            <Text style={[styles.dayTabText, activeDay === i && styles.dayTabTextActive]}>{d}</Text>
            {i === todayIdx && <View style={styles.todayDot} />}
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color="#FFF" /></View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 100 }}>
          <View style={styles.dayHeaderCard}>
            <Text style={styles.dayHeaderTitle}>{DAYS_LONG[activeDay]}</Text>
            <View style={styles.totalsRow}>
              <Text style={styles.totalsItem}><Text style={styles.totalsNum}>{totals.cal}</Text> kcal</Text>
              <Text style={styles.totalsItem}><Text style={styles.totalsNum}>{totals.pro}</Text>g P</Text>
              <Text style={styles.totalsItem}><Text style={styles.totalsNum}>{totals.car}</Text>g C</Text>
              <Text style={styles.totalsItem}><Text style={styles.totalsNum}>{totals.fat}</Text>g G</Text>
            </View>
            {activeDay === todayIdx && (
              <Text style={styles.tipText}>💡 Marque o checkbox para registrar a refeição no consumo de hoje</Text>
            )}
          </View>

          {MEAL_TYPES.map((mt) => {
            const items: SlotItem[] = plan[String(activeDay)]?.[mt.id] || [];
            return (
              <View key={mt.id} style={styles.mealSection}>
                <View style={styles.mealHeader}>
                  <Text style={styles.mealEmoji}>{mt.emoji}</Text>
                  <Text style={styles.mealTitle}>{mt.label}</Text>
                  <TouchableOpacity
                    testID={`add-${activeDay}-${mt.id}`}
                    onPress={() => openPicker(activeDay, mt.id)}
                    style={styles.addBtn}
                  >
                    <Ionicons name="add" size={16} color="#000" />
                    <Text style={styles.addBtnText}>Receita</Text>
                  </TouchableOpacity>
                </View>

                {items.length === 0 && (
                  <Text style={styles.emptyText}>Nenhuma refeição planejada</Text>
                )}

                {items.map((it) => {
                  const checked = !!loggedToday[it.slot_id];
                  const busy = busySlot === it.slot_id;
                  const canCheck = activeDay === todayIdx;
                  return (
                    <View key={it.slot_id} style={[styles.slotItem, checked && styles.slotItemChecked]}>
                      <TouchableOpacity
                        testID={`check-${it.slot_id}`}
                        onPress={() => canCheck && !busy && toggleSlotChecked(it, mt.id)}
                        disabled={!canCheck || busy}
                        style={[styles.checkbox, checked && styles.checkboxChecked, !canCheck && { opacity: 0.4 }]}
                      >
                        {busy ? <ActivityIndicator size="small" color="#FFD400" /> : checked ? <Ionicons name="checkmark" size={16} color="#000" /> : null}
                      </TouchableOpacity>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.slotName, checked && styles.slotNameChecked]} numberOfLines={1}>{it.name}</Text>
                        <Text style={styles.slotMacros}>
                          {Math.round(it.calories)} kcal · P{Math.round(it.protein)} · C{Math.round(it.carbs)} · G{Math.round(it.fat)}
                        </Text>
                      </View>
                      <TouchableOpacity
                        testID={`del-${it.slot_id}`}
                        onPress={() => deleteSlotItem(activeDay, mt.id, it.slot_id)}
                        style={styles.delBtn}
                      >
                        <Ionicons name="trash-outline" size={16} color="#71717A" />
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>
            );
          })}

          {recipes.length === 0 && (
            <TouchableOpacity onPress={() => router.push('/my-recipes')} style={styles.emptyRecipesCta}>
              <Ionicons name="restaurant-outline" size={18} color="#FFD400" />
              <Text style={styles.emptyRecipesText}>Cadastre receitas em "Minhas Receitas" para usar no planner</Text>
              <Ionicons name="chevron-forward" size={16} color="#71717A" />
            </TouchableOpacity>
          )}
        </ScrollView>
      )}

      {/* Recipe Picker Modal */}
      <Modal visible={!!pickerSlot} transparent animationType="slide" onRequestClose={() => setPickerSlot(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
          <View style={styles.pickerCard}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>Escolher Receita</Text>
              <TouchableOpacity onPress={() => setPickerSlot(null)} testID="close-picker">
                <Ionicons name="close" size={22} color="#FFF" />
              </TouchableOpacity>
            </View>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={16} color="#71717A" />
              <TextInput
                testID="picker-search"
                style={styles.searchInput}
                placeholder="Buscar receita..."
                placeholderTextColor="#52525B"
                value={search}
                onChangeText={setSearch}
              />
            </View>
            <ScrollView style={{ maxHeight: 400 }}>
              {filteredRecipes.length === 0 && (
                <View style={{ padding: 24, alignItems: 'center' }}>
                  <Text style={{ color: '#71717A', fontSize: 13, marginBottom: 12 }}>Nenhuma receita encontrada</Text>
                  <TouchableOpacity
                    onPress={() => { setPickerSlot(null); router.push('/my-recipes'); }}
                    style={styles.gotoRecipesBtn}
                  >
                    <Ionicons name="add" size={14} color="#000" />
                    <Text style={styles.gotoRecipesText}>Cadastrar receita</Text>
                  </TouchableOpacity>
                </View>
              )}
              {filteredRecipes.map((r) => (
                <TouchableOpacity
                  key={r.recipe_id}
                  testID={`pick-${r.recipe_id}`}
                  onPress={() => addRecipeToSlot(r)}
                  style={styles.recipeRow}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.recipeRowName}>{r.name}</Text>
                    <Text style={styles.recipeRowSub}>
                      {Math.round(r.calories)} kcal · P{Math.round(r.protein)}g · C{Math.round(r.carbs)}g · G{Math.round(r.fat)}g
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="#71717A" />
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#1F1F22' },
  iconBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  title: { color: '#FFF', fontSize: 17, fontWeight: '800' },
  subtitle: { color: '#71717A', fontSize: 11, fontWeight: '600' },
  dayTabs: { flexDirection: 'row', paddingHorizontal: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#1F1F22', gap: 4 },
  dayTab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 10, backgroundColor: 'transparent', position: 'relative' },
  dayTabActive: { backgroundColor: '#FFFFFF' },
  dayTabText: { color: '#71717A', fontSize: 12, fontWeight: '700' },
  dayTabTextActive: { color: '#000', fontWeight: '900' },
  todayDot: { position: 'absolute', bottom: 3, width: 4, height: 4, borderRadius: 2, backgroundColor: '#FFD400' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  dayHeaderCard: { backgroundColor: '#0A0A0A', borderColor: '#27272A', borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 14 },
  dayHeaderTitle: { color: '#FFF', fontSize: 18, fontWeight: '800', marginBottom: 8 },
  totalsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  totalsItem: { color: '#A1A1AA', fontSize: 12, fontWeight: '600' },
  totalsNum: { color: '#FFD400', fontWeight: '900' },
  tipText: { color: '#A1A1AA', fontSize: 11, marginTop: 8, fontStyle: 'italic' },
  mealSection: { marginBottom: 16 },
  mealHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  mealEmoji: { fontSize: 18 },
  mealTitle: { flex: 1, color: '#FFF', fontSize: 14, fontWeight: '800' },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#FFFFFF' },
  addBtnText: { color: '#000', fontSize: 11, fontWeight: '800' },
  emptyText: { color: '#52525B', fontSize: 12, fontStyle: 'italic', paddingVertical: 6, paddingHorizontal: 4 },
  slotItem: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, backgroundColor: '#0A0A0A', borderColor: '#27272A', borderWidth: 1, borderRadius: 12, marginBottom: 6 },
  slotItemChecked: { borderColor: 'rgba(255,212,0,0.4)', backgroundColor: 'rgba(255,212,0,0.04)' },
  checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: '#52525B', alignItems: 'center', justifyContent: 'center' },
  checkboxChecked: { backgroundColor: '#FFD400', borderColor: '#FFD400' },
  slotName: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  slotNameChecked: { textDecorationLine: 'line-through', color: '#A1A1AA' },
  slotMacros: { color: '#71717A', fontSize: 11, fontWeight: '600', marginTop: 2 },
  delBtn: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  emptyRecipesCta: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, backgroundColor: '#1a1a0a', borderColor: 'rgba(255,212,0,0.3)', borderWidth: 1, borderRadius: 12, marginTop: 8 },
  emptyRecipesText: { flex: 1, color: '#FFD400', fontSize: 12, fontWeight: '600' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  pickerCard: { backgroundColor: '#0A0A0A', borderTopLeftRadius: 22, borderTopRightRadius: 22, borderColor: '#27272A', borderWidth: 1, padding: 18, maxHeight: '80%' },
  modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  modalTitle: { color: '#FFF', fontSize: 17, fontWeight: '800' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#000', borderColor: '#27272A', borderWidth: 1, borderRadius: 10, marginBottom: 12 },
  searchInput: { flex: 1, color: '#FFF', fontSize: 14 },
  recipeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderBottomWidth: 1, borderBottomColor: '#1F1F22' },
  recipeRowName: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  recipeRowSub: { color: '#71717A', fontSize: 11, marginTop: 2, fontWeight: '600' },
  gotoRecipesBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#FFD400', borderRadius: 10 },
  gotoRecipesText: { color: '#000', fontWeight: '800', fontSize: 12 },
});
