import { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal, TextInput, Alert, RefreshControl, ActivityIndicator, Platform, KeyboardAvoidingView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import SafeScreen from '../components/SafeScreen';
import { ListSkeleton } from '../components/Skeleton';
import { haptic } from '../lib/haptic';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Recipe {
  recipe_id: string;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  serving: string;
  notes?: string;
}

const MEAL_TYPES = [
  { id: 'breakfast', label: 'Café da Manhã', emoji: '🌅' },
  { id: 'lunch', label: 'Almoço', emoji: '🍽️' },
  { id: 'snack', label: 'Lanche', emoji: '🍎' },
  { id: 'dinner', label: 'Jantar', emoji: '🌙' },
];

export default function MyRecipesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ pickerMode?: string; date?: string; mealType?: string }>();
  const isPicker = params.pickerMode === '1';
  const insets = useSafeAreaInsets();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [recipeLimit, setRecipeLimit] = useState(3);
  const [isPro, setIsPro] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Recipe | null>(null);
  const [name, setName] = useState('');
  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [serving, setServing] = useState('');
  const [saving, setSaving] = useState(false);
  // Quick log state
  const [showQuickLog, setShowQuickLog] = useState<Recipe | null>(null);
  const [quickQty, setQuickQty] = useState('1');
  const [quickType, setQuickType] = useState('lunch');

  const fetchRecipes = async () => {
    try {
      const t = await AsyncStorage.getItem('session_token');
      const r = await fetch(`${BACKEND_URL}/api/recipes`, { headers: { Authorization: `Bearer ${t}` } });
      if (r.ok) {
        const j = await r.json();
        setRecipes(j.recipes || []);
        setRecipeLimit(j.limit || 3);
        setIsPro(j.is_pro || false);
      }
    } catch {}
    setLoading(false);
  };

  useEffect(() => { fetchRecipes(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchRecipes();
    setRefreshing(false);
  }, []);

  const openCreate = () => {
    if (!isPro && recipes.length >= recipeLimit) {
      Alert.alert(
        'Limite atingido',
        `Free permite ${recipeLimit} receitas. Faça upgrade para receitas ilimitadas + temas exclusivos!`,
        [
          { text: 'Cancelar' },
          { text: 'Ver Pro', onPress: () => router.push('/paywall') },
        ]
      );
      return;
    }
    haptic.light();
    setEditing(null);
    setName(''); setCalories(''); setProtein(''); setCarbs(''); setFat(''); setServing('');
    setShowForm(true);
  };

  const openEdit = (r: Recipe) => {
    haptic.light();
    setEditing(r);
    setName(r.name);
    setCalories(String(r.calories));
    setProtein(String(r.protein));
    setCarbs(String(r.carbs));
    setFat(String(r.fat));
    setServing(r.serving || '');
    setShowForm(true);
  };

  const saveRecipe = async () => {
    if (!name.trim()) {
      Alert.alert('Erro', 'Nome obrigatório');
      return;
    }
    setSaving(true);
    try {
      const t = await AsyncStorage.getItem('session_token');
      const body = {
        name: name.trim(),
        calories: parseFloat(calories.replace(',', '.')) || 0,
        protein: parseFloat(protein.replace(',', '.')) || 0,
        carbs: parseFloat(carbs.replace(',', '.')) || 0,
        fat: parseFloat(fat.replace(',', '.')) || 0,
        serving: serving.trim() || '1 porção',
      };
      const url = editing ? `${BACKEND_URL}/api/recipes/${editing.recipe_id}` : `${BACKEND_URL}/api/recipes`;
      const method = editing ? 'PATCH' : 'POST';
      const r = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
        body: JSON.stringify(body),
      });
      if (r.ok) {
        haptic.success();
        setShowForm(false);
        await fetchRecipes();
      } else if (r.status === 403) {
        Alert.alert('Limite atingido', 'Free permite 3 receitas. Vire Pro para ilimitadas!', [
          { text: 'Cancelar' },
          { text: 'Ver Pro', onPress: () => router.push('/paywall') },
        ]);
      } else {
        const j = await r.json().catch(() => ({}));
        Alert.alert('Erro', j.detail || 'Falha ao salvar');
      }
    } catch {
      Alert.alert('Erro', 'Falha de conexão');
    }
    setSaving(false);
  };

  const deleteRecipe = (r: Recipe) => {
    Alert.alert('Excluir receita?', `"${r.name}" será removida.`, [
      { text: 'Cancelar' },
      {
        text: 'Excluir', style: 'destructive', onPress: async () => {
          haptic.medium();
          try {
            const t = await AsyncStorage.getItem('session_token');
            await fetch(`${BACKEND_URL}/api/recipes/${r.recipe_id}`, {
              method: 'DELETE', headers: { Authorization: `Bearer ${t}` },
            });
            fetchRecipes();
          } catch {}
        },
      },
    ]);
  };

  const openQuickLog = (r: Recipe) => {
    haptic.light();
    setQuickQty('1');
    setQuickType(params.mealType || 'lunch');
    setShowQuickLog(r);
  };

  const submitQuickLog = async () => {
    if (!showQuickLog) return;
    const qty = parseFloat(quickQty.replace(',', '.')) || 1;
    try {
      const t = await AsyncStorage.getItem('session_token');
      const r = await fetch(`${BACKEND_URL}/api/recipes/${showQuickLog.recipe_id}/log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
        body: JSON.stringify({ quantity: qty, meal_type: quickType, date: params.date }),
      });
      if (r.ok) {
        haptic.success();
        setShowQuickLog(null);
        Alert.alert('✓ Adicionada!', `${showQuickLog.name} foi adicionada às suas refeições.`);
      } else {
        Alert.alert('Erro', 'Falha ao registrar');
      }
    } catch {}
  };

  const filtered = search.trim()
    ? recipes.filter((r) => r.name.toLowerCase().includes(search.toLowerCase().trim()))
    : recipes;

  return (
    <SafeScreen>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color="#FFF" />
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.title}>{isPicker ? 'Escolher Receita' : 'Minhas Receitas'}</Text>
          {!isPro && !isPicker && (
            <Text style={styles.limitSub}>{recipes.length}/{recipeLimit} · Pro: ilimitadas</Text>
          )}
        </View>
        <TouchableOpacity testID="add-recipe-btn" onPress={openCreate} style={styles.addBtn}>
          <Ionicons name="add" size={22} color="#000" />
        </TouchableOpacity>
      </View>

      {/* Search */}
      <View style={[styles.searchRow, { marginHorizontal: 16, marginTop: 12 }]}>
        <Ionicons name="search" size={16} color="#71717A" style={{ marginLeft: 12 }} />
        <TextInput
          testID="search-recipes-input"
          style={styles.searchInput}
          placeholder="Buscar receita..."
          placeholderTextColor="#52525B"
          value={search}
          onChangeText={setSearch}
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch('')} style={{ paddingHorizontal: 10 }}>
            <Ionicons name="close-circle" size={16} color="#71717A" />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 80 + insets.bottom }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFF" />}
      >
        {loading ? (
          <ListSkeleton rows={3} height={100} />
        ) : filtered.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyEmoji}>🍳</Text>
            <Text style={styles.emptyTitle}>{search ? 'Nada encontrado' : 'Sem receitas ainda'}</Text>
            <Text style={styles.emptyDesc}>
              {search ? 'Tente outro termo' : 'Cadastre suas refeições favoritas para registrar com 1 toque'}
            </Text>
            {!search && (
              <TouchableOpacity testID="empty-create-btn" style={styles.emptyBtn} onPress={openCreate}>
                <Ionicons name="add" size={16} color="#000" />
                <Text style={styles.emptyBtnText}>Criar Primeira Receita</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          filtered.map((r) => (
            <View key={r.recipe_id} style={styles.recipeCard}>
              <TouchableOpacity
                testID={`recipe-${r.recipe_id}`}
                style={{ flex: 1 }}
                onPress={() => openQuickLog(r)}
                activeOpacity={0.85}
              >
                <View style={styles.recipeHead}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.recipeName}>{r.name}</Text>
                    <Text style={styles.recipeServing}>{r.serving}</Text>
                  </View>
                  <View style={styles.kcalBadge}>
                    <Text style={styles.kcalNum}>{r.calories}</Text>
                    <Text style={styles.kcalLab}>kcal</Text>
                  </View>
                </View>
                <View style={styles.macros}>
                  <View style={styles.macroPill}>
                    <View style={[styles.macroDot, { backgroundColor: '#3B82F6' }]} />
                    <Text style={styles.macroText}>P {r.protein}g</Text>
                  </View>
                  <View style={styles.macroPill}>
                    <View style={[styles.macroDot, { backgroundColor: '#F59E0B' }]} />
                    <Text style={styles.macroText}>C {r.carbs}g</Text>
                  </View>
                  <View style={styles.macroPill}>
                    <View style={[styles.macroDot, { backgroundColor: '#EF4444' }]} />
                    <Text style={styles.macroText}>G {r.fat}g</Text>
                  </View>
                </View>
              </TouchableOpacity>
              <View style={styles.cardActions}>
                <TouchableOpacity testID={`edit-${r.recipe_id}`} onPress={() => openEdit(r)} style={styles.iconBtn}>
                  <Ionicons name="pencil" size={14} color="#A1A1AA" />
                </TouchableOpacity>
                <TouchableOpacity testID={`delete-${r.recipe_id}`} onPress={() => deleteRecipe(r)} style={styles.iconBtn}>
                  <Ionicons name="trash-outline" size={14} color="#71717A" />
                </TouchableOpacity>
                <TouchableOpacity testID={`log-${r.recipe_id}`} onPress={() => openQuickLog(r)} style={[styles.iconBtn, styles.logBtn]}>
                  <Ionicons name="add-circle" size={18} color="#000" />
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {/* Create / Edit modal */}
      <Modal visible={showForm} animationType="slide" transparent onRequestClose={() => setShowForm(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
          <View style={[styles.modalCard, { paddingBottom: 18 + Math.max(insets.bottom, 16) }]}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>{editing ? 'Editar Receita' : 'Nova Receita'}</Text>
              <TouchableOpacity testID="close-form-btn" onPress={() => setShowForm(false)}>
                <Ionicons name="close" size={22} color="#FFF" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 460 }} keyboardShouldPersistTaps="handled">
              <Text style={styles.fieldLabel}>Nome</Text>
              <TextInput testID="recipe-name-input" style={styles.input} placeholder="ex: Frango com batata doce" placeholderTextColor="#52525B" value={name} onChangeText={setName} />

              <Text style={styles.fieldLabel}>Porção</Text>
              <TextInput testID="recipe-serving-input" style={styles.input} placeholder="ex: 200g, 1 prato, 1 copo" placeholderTextColor="#52525B" value={serving} onChangeText={setServing} />

              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Calorias</Text>
                  <TextInput testID="recipe-cal-input" style={styles.input} placeholder="450" placeholderTextColor="#52525B" keyboardType="decimal-pad" value={calories} onChangeText={setCalories} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Proteína (g)</Text>
                  <TextInput testID="recipe-prot-input" style={styles.input} placeholder="35" placeholderTextColor="#52525B" keyboardType="decimal-pad" value={protein} onChangeText={setProtein} />
                </View>
              </View>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Carbs (g)</Text>
                  <TextInput testID="recipe-carb-input" style={styles.input} placeholder="55" placeholderTextColor="#52525B" keyboardType="decimal-pad" value={carbs} onChangeText={setCarbs} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Gordura (g)</Text>
                  <TextInput testID="recipe-fat-input" style={styles.input} placeholder="12" placeholderTextColor="#52525B" keyboardType="decimal-pad" value={fat} onChangeText={setFat} />
                </View>
              </View>
            </ScrollView>

            <View style={styles.modalFoot}>
              <TouchableOpacity style={styles.btnSec} onPress={() => setShowForm(false)} disabled={saving}>
                <Text style={styles.btnSecText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="save-recipe-btn" style={[styles.btnPrim, saving && { opacity: 0.5 }]} onPress={saveRecipe} disabled={saving}>
                {saving ? <ActivityIndicator size="small" color="#000" /> : <Ionicons name="checkmark" size={16} color="#000" />}
                <Text style={styles.btnPrimText}>{saving ? 'Salvando...' : 'Salvar'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Quick Log modal */}
      <Modal visible={!!showQuickLog} animationType="slide" transparent onRequestClose={() => setShowQuickLog(null)}>
        <View style={styles.overlay}>
          <View style={[styles.modalCard, { paddingBottom: 18 + Math.max(insets.bottom, 16) }]}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>Registrar Refeição</Text>
              <TouchableOpacity onPress={() => setShowQuickLog(null)}>
                <Ionicons name="close" size={22} color="#FFF" />
              </TouchableOpacity>
            </View>

            {showQuickLog && (
              <>
                <View style={styles.recipePreview}>
                  <Text style={styles.previewName}>{showQuickLog.name}</Text>
                  <Text style={styles.previewMacros}>
                    {Math.round(showQuickLog.calories * (parseFloat(quickQty.replace(',', '.')) || 1))} kcal ·{' '}
                    P {Math.round(showQuickLog.protein * (parseFloat(quickQty.replace(',', '.')) || 1))}g ·{' '}
                    C {Math.round(showQuickLog.carbs * (parseFloat(quickQty.replace(',', '.')) || 1))}g ·{' '}
                    G {Math.round(showQuickLog.fat * (parseFloat(quickQty.replace(',', '.')) || 1))}g
                  </Text>
                </View>

                <Text style={styles.fieldLabel}>Tipo</Text>
                <View style={styles.typeGrid}>
                  {MEAL_TYPES.map((mt) => (
                    <TouchableOpacity
                      key={mt.id}
                      testID={`type-${mt.id}`}
                      onPress={() => setQuickType(mt.id)}
                      style={[styles.typePill, quickType === mt.id && styles.typePillActive]}
                    >
                      <Text style={styles.typeEmoji}>{mt.emoji}</Text>
                      <Text style={[styles.typeText, quickType === mt.id && styles.typeTextActive]}>{mt.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.fieldLabel}>Quantidade ({showQuickLog.serving})</Text>
                <TextInput
                  testID="qty-input"
                  style={styles.input}
                  placeholder="1"
                  placeholderTextColor="#52525B"
                  keyboardType="decimal-pad"
                  value={quickQty}
                  onChangeText={setQuickQty}
                />
              </>
            )}

            <View style={styles.modalFoot}>
              <TouchableOpacity style={styles.btnSec} onPress={() => setShowQuickLog(null)}>
                <Text style={styles.btnSecText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="confirm-log-btn" style={styles.btnPrim} onPress={submitQuickLog}>
                <Ionicons name="checkmark" size={16} color="#000" />
                <Text style={styles.btnPrimText}>Adicionar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: '#1F1F22' },
  backBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800', color: '#FFF' },
  limitSub: { color: '#71717A', fontSize: 10, fontWeight: '700', marginTop: 2 },
  addBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#FFF', alignItems: 'center', justifyContent: 'center' },
  searchRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0a0a0a', borderRadius: 12, borderWidth: 1, borderColor: '#27272A' },
  searchInput: { flex: 1, color: '#FFF', fontSize: 14, paddingHorizontal: 10, paddingVertical: 12, fontWeight: '500' },
  empty: { padding: 36, alignItems: 'center', gap: 8 },
  emptyEmoji: { fontSize: 56, marginBottom: 4 },
  emptyTitle: { color: '#FFF', fontSize: 17, fontWeight: '800' },
  emptyDesc: { color: '#A1A1AA', fontSize: 13, textAlign: 'center', marginBottom: 16 },
  emptyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFF', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
  emptyBtnText: { color: '#000', fontWeight: '800', fontSize: 13 },
  recipeCard: { flexDirection: 'row', backgroundColor: '#0a0a0a', borderColor: '#27272A', borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 10, gap: 10 },
  recipeHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  recipeName: { color: '#FFF', fontSize: 15, fontWeight: '800' },
  recipeServing: { color: '#71717A', fontSize: 11, marginTop: 2, fontWeight: '600' },
  kcalBadge: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#1F1F22', borderRadius: 10 },
  kcalNum: { color: '#FFD400', fontSize: 16, fontWeight: '900' },
  kcalLab: { color: '#A1A1AA', fontSize: 9, fontWeight: '700', textTransform: 'uppercase' },
  macros: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  macroPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: '#000', borderRadius: 10, borderWidth: 1, borderColor: '#1F1F22' },
  macroDot: { width: 6, height: 6, borderRadius: 3 },
  macroText: { color: '#D4D4D8', fontSize: 11, fontWeight: '700' },
  cardActions: { flexDirection: 'column', gap: 6, justifyContent: 'space-between' },
  iconBtn: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1F1F22' },
  logBtn: { backgroundColor: '#FFD400' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#0a0a0a', borderTopLeftRadius: 22, borderTopRightRadius: 22, borderColor: '#27272A', borderWidth: 1, padding: 18, maxHeight: '92%' },
  modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  modalTitle: { color: '#FFF', fontSize: 18, fontWeight: '900' },
  fieldLabel: { color: '#71717A', fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6, marginTop: 8 },
  input: { backgroundColor: '#000', borderColor: '#27272A', borderWidth: 1, borderRadius: 10, padding: 12, color: '#FFF', fontSize: 15, fontWeight: '600', marginBottom: 4 },
  row: { flexDirection: 'row', gap: 8 },
  modalFoot: { flexDirection: 'row', gap: 8, marginTop: 14 },
  btnSec: { flex: 1, padding: 14, borderRadius: 10, borderColor: '#27272A', borderWidth: 1, alignItems: 'center' },
  btnSecText: { color: '#FFF', fontWeight: '700' },
  btnPrim: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, padding: 14, borderRadius: 10, backgroundColor: '#FFF' },
  btnPrimText: { color: '#000', fontWeight: '800' },
  recipePreview: { padding: 12, backgroundColor: '#1a1a0a', borderColor: 'rgba(255,212,0,0.3)', borderWidth: 1, borderRadius: 10, marginBottom: 8 },
  previewName: { color: '#FFD400', fontSize: 15, fontWeight: '900' },
  previewMacros: { color: '#D4D4D8', fontSize: 12, marginTop: 4, fontWeight: '600' },
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
  typePill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#000' },
  typePillActive: { backgroundColor: '#FFF', borderColor: '#FFF' },
  typeEmoji: { fontSize: 13 },
  typeText: { color: '#A1A1AA', fontSize: 12, fontWeight: '700' },
  typeTextActive: { color: '#000' },
});
