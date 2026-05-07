import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { haptic } from '../lib/haptic';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface FrequentMeal {
  name: string;
  count: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export default function FrequentMealsBar({ onAdd }: { onAdd: (item: any, mealType: string) => Promise<void> | void }) {
  const [items, setItems] = useState<FrequentMeal[]>([]);
  const [yesterday, setYesterday] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const token = await AsyncStorage.getItem('session_token');
        const [r1, r2] = await Promise.all([
          fetch(`${BACKEND_URL}/api/meals/frequent?limit=8`, { headers: { Authorization: `Bearer ${token}` } }),
          fetch(`${BACKEND_URL}/api/meals/yesterday`, { headers: { Authorization: `Bearer ${token}` } }),
        ]);
        if (r1.ok) setItems(await r1.json());
        if (r2.ok) setYesterday(await r2.json());
      } catch {}
      setLoading(false);
    })();
  }, []);

  const repeatYesterday = async () => {
    haptic.success();
    for (const meal of yesterday) {
      await onAdd(meal.items[0], meal.meal_type);
    }
  };

  if (loading) return null;
  if (items.length === 0 && yesterday.length === 0) return null;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Rápido</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }}>
        {yesterday.length > 0 && (
          <TouchableOpacity testID="repeat-yesterday-btn" style={[styles.chip, styles.chipPrimary]} onPress={repeatYesterday}>
            <Ionicons name="copy" size={13} color="#000" />
            <Text style={[styles.chipText, { color: '#000' }]}>Repetir Ontem</Text>
          </TouchableOpacity>
        )}
        {items.map((it, i) => (
          <TouchableOpacity key={i} testID={`freq-${i}`} style={styles.chip} onPress={() => { haptic.light(); onAdd({ name: it.name, calories: it.calories, protein: it.protein, carbs: it.carbs, fat: it.fat }, 'snack'); }}>
            <Text style={styles.chipText} numberOfLines={1}>{it.name}</Text>
            <Text style={styles.chipCount}>×{it.count}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingTop: 8, paddingBottom: 4 },
  title: { fontSize: 11, color: '#71717A', fontWeight: '700', marginBottom: 8, marginLeft: 16, textTransform: 'uppercase', letterSpacing: 0.5 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#0A0A0A', marginLeft: 0, maxWidth: 180 },
  chipPrimary: { backgroundColor: '#FFF', borderColor: '#FFF' },
  chipText: { fontSize: 12, color: '#FFF', fontWeight: '600' },
  chipCount: { fontSize: 10, color: '#A1A1AA', fontWeight: '700' },
});
