import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SafeScreen from '../components/SafeScreen';
import { handleProGate } from '../lib/proGate';
import { haptic } from '../lib/haptic';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface RecipeOut {
  name: string;
  prep_time_min: number;
  servings: number;
  ingredients: { item: string; amount: string }[];
  instructions: string[];
  totals_per_serving: { calories: number; protein: number; carbs: number; fat: number };
}

export default function RecipeGeneratorScreen() {
  const router = useRouter();
  const [ingredients, setIngredients] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [targetCal, setTargetCal] = useState('');
  const [targetProt, setTargetProt] = useState('');
  const [pref, setPref] = useState('');
  const [loading, setLoading] = useState(false);
  const [recipe, setRecipe] = useState<RecipeOut | null>(null);

  const addIngredient = () => {
    if (!input.trim()) return;
    haptic.light();
    setIngredients([...ingredients, input.trim()]);
    setInput('');
  };

  const removeIngredient = (i: number) => {
    haptic.light();
    setIngredients(ingredients.filter((_, idx) => idx !== i));
  };

  const generate = async () => {
    if (ingredients.length === 0) {
      Alert.alert('Atenção', 'Adicione ao menos um ingrediente.');
      return;
    }
    setLoading(true);
    setRecipe(null);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/ai/recipe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          ingredients,
          target_calories: targetCal ? parseFloat(targetCal) : null,
          target_protein: targetProt ? parseFloat(targetProt) : null,
          dietary_preferences: pref || null,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setRecipe(data);
        haptic.success();
      } else if (await handleProGate(res, router)) {
        // handled
      } else {
        Alert.alert('Erro', 'Falha ao gerar receita.');
      }
    } catch {
      Alert.alert('Erro', 'Falha de conexão.');
    }
    setLoading(false);
  };

  const addToDiary = async () => {
    if (!recipe) return;
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/meals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          meal_type: 'lunch',
          items: [{
            name: recipe.name,
            calories: recipe.totals_per_serving.calories,
            protein: recipe.totals_per_serving.protein,
            carbs: recipe.totals_per_serving.carbs,
            fat: recipe.totals_per_serving.fat,
          }],
        }),
      });
      if (res.ok) {
        haptic.success();
        Alert.alert('Adicionado!', 'Receita adicionada ao seu diário.');
      }
    } catch {}
  };

  return (
    <SafeScreen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="chevron-back" size={24} color="#FFF" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Gerador de Receitas</Text>
            <Text style={styles.subtitle}>IA cria receita com seus ingredientes</Text>
          </View>
          <View style={styles.proBadge}><Text style={styles.proText}>PRO</Text></View>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 80 }}>
          <Text style={styles.label}>Ingredientes</Text>
          <View style={styles.inputRow}>
            <TextInput
              testID="ingredient-input"
              style={styles.input}
              placeholder="Ex: Frango, arroz, brócolis"
              placeholderTextColor="#52525B"
              value={input}
              onChangeText={setInput}
              onSubmitEditing={addIngredient}
              returnKeyType="done"
            />
            <TouchableOpacity style={styles.addBtn} onPress={addIngredient}>
              <Ionicons name="add" size={20} color="#000" />
            </TouchableOpacity>
          </View>
          <View style={styles.tagsRow}>
            {ingredients.map((ing, i) => (
              <TouchableOpacity key={i} style={styles.tag} onPress={() => removeIngredient(i)}>
                <Text style={styles.tagText}>{ing}</Text>
                <Ionicons name="close" size={12} color="#A1A1AA" />
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Meta de Calorias (opcional)</Text>
          <TextInput style={styles.input} placeholder="Ex: 600" placeholderTextColor="#52525B" keyboardType="numeric" value={targetCal} onChangeText={setTargetCal} />

          <Text style={styles.label}>Meta de Proteína (g, opcional)</Text>
          <TextInput style={styles.input} placeholder="Ex: 40" placeholderTextColor="#52525B" keyboardType="numeric" value={targetProt} onChangeText={setTargetProt} />

          <Text style={styles.label}>Restrições / Preferências</Text>
          <TextInput style={styles.input} placeholder="Ex: sem glúten, vegetariano" placeholderTextColor="#52525B" value={pref} onChangeText={setPref} />

          <TouchableOpacity testID="generate-recipe-btn" style={[styles.generateBtn, loading && { opacity: 0.5 }]} onPress={generate} disabled={loading}>
            {loading ? <ActivityIndicator color="#000" /> : <><Ionicons name="sparkles" size={18} color="#000" /><Text style={styles.generateText}>Gerar Receita com IA</Text></>}
          </TouchableOpacity>

          {recipe && (
            <View style={styles.recipeCard}>
              <Text style={styles.recipeName}>{recipe.name}</Text>
              <View style={styles.metaPills}>
                <View style={styles.metaPill}><Ionicons name="time-outline" size={12} color="#A1A1AA" /><Text style={styles.metaText}>{recipe.prep_time_min}min</Text></View>
                <View style={styles.metaPill}><Ionicons name="people-outline" size={12} color="#A1A1AA" /><Text style={styles.metaText}>{recipe.servings} porções</Text></View>
              </View>

              <View style={styles.macroRow}>
                <View style={styles.macroBox}><Text style={styles.macroVal}>{Math.round(recipe.totals_per_serving.calories)}</Text><Text style={styles.macroLab}>kcal</Text></View>
                <View style={styles.macroBox}><Text style={styles.macroVal}>{Math.round(recipe.totals_per_serving.protein)}g</Text><Text style={styles.macroLab}>prot</Text></View>
                <View style={styles.macroBox}><Text style={styles.macroVal}>{Math.round(recipe.totals_per_serving.carbs)}g</Text><Text style={styles.macroLab}>carb</Text></View>
                <View style={styles.macroBox}><Text style={styles.macroVal}>{Math.round(recipe.totals_per_serving.fat)}g</Text><Text style={styles.macroLab}>gord</Text></View>
              </View>

              <Text style={styles.sectionTitle}>Ingredientes</Text>
              {recipe.ingredients.map((ing, i) => (
                <Text key={i} style={styles.ingLine}>• {ing.amount} de {ing.item}</Text>
              ))}

              <Text style={styles.sectionTitle}>Modo de Preparo</Text>
              {recipe.instructions.map((step, i) => (
                <Text key={i} style={styles.stepLine}><Text style={styles.stepNum}>{i + 1}.</Text> {step}</Text>
              ))}

              <TouchableOpacity style={styles.addDiaryBtn} onPress={addToDiary}>
                <Ionicons name="add-circle" size={16} color="#FFF" />
                <Text style={styles.addDiaryText}>Adicionar ao Diário</Text>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderBottomWidth: 1, borderBottomColor: '#1F1F22' },
  backBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800', color: '#FFF' },
  subtitle: { fontSize: 11, color: '#A1A1AA', marginTop: 2 },
  proBadge: { backgroundColor: '#FBBF24', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  proText: { fontSize: 10, fontWeight: '900', color: '#000' },
  label: { fontSize: 12, color: '#A1A1AA', marginTop: 16, marginBottom: 6, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  inputRow: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, backgroundColor: '#0A0A0A', borderRadius: 10, padding: 12, color: '#FFF', fontSize: 14, borderWidth: 1, borderColor: '#27272A' },
  addBtn: { width: 44, height: 44, borderRadius: 10, backgroundColor: '#FFF', alignItems: 'center', justifyContent: 'center' },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#1F1F22', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14 },
  tagText: { fontSize: 12, color: '#FFF', fontWeight: '500' },
  generateBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FFF', paddingVertical: 14, borderRadius: 12, marginTop: 24 },
  generateText: { fontSize: 15, fontWeight: '800', color: '#000' },
  recipeCard: { marginTop: 24, padding: 16, backgroundColor: '#0A0A0A', borderRadius: 14, borderWidth: 1, borderColor: '#27272A' },
  recipeName: { fontSize: 20, fontWeight: '900', color: '#FFF', marginBottom: 8 },
  metaPills: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  metaPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: '#1F1F22' },
  metaText: { fontSize: 11, color: '#D4D4D8' },
  macroRow: { flexDirection: 'row', gap: 6, marginBottom: 12 },
  macroBox: { flex: 1, alignItems: 'center', padding: 10, backgroundColor: '#000', borderRadius: 10 },
  macroVal: { fontSize: 16, fontWeight: '900', color: '#FFF' },
  macroLab: { fontSize: 10, color: '#A1A1AA', marginTop: 2, textTransform: 'uppercase' },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: '#FFF', marginTop: 14, marginBottom: 8 },
  ingLine: { fontSize: 13, color: '#D4D4D8', marginBottom: 4 },
  stepLine: { fontSize: 13, color: '#D4D4D8', marginBottom: 8, lineHeight: 19 },
  stepNum: { fontWeight: '800', color: '#FFF' },
  addDiaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: '#27272A', marginTop: 16 },
  addDiaryText: { fontSize: 13, fontWeight: '700', color: '#FFF' },
});
