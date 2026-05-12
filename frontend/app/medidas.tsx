/**
 * VythaLab — Registrar Medidas Corporais.
 * Posts to POST /api/measurements.
 */
import React, { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  Alert, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SafeScreen from '../components/SafeScreen';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Field {
  key: string; label: string; suffix: string; icon: keyof typeof import('@expo/vector-icons/Ionicons').glyphMap;
}

const FIELDS: Field[] = [
  { key: 'weight_kg',    label: 'Peso',           suffix: 'kg', icon: 'scale' },
  { key: 'body_fat_pct', label: 'Gordura',        suffix: '%',  icon: 'analytics' },
  { key: 'waist_cm',     label: 'Cintura',        suffix: 'cm', icon: 'resize' },
  { key: 'chest_cm',     label: 'Peito',          suffix: 'cm', icon: 'expand' },
  { key: 'arm_cm',       label: 'Braço',          suffix: 'cm', icon: 'barbell' },
  { key: 'thigh_cm',     label: 'Coxa',           suffix: 'cm', icon: 'walk' },
  { key: 'hip_cm',       label: 'Quadril',        suffix: 'cm', icon: 'body' },
  { key: 'neck_cm',      label: 'Pescoço',        suffix: 'cm', icon: 'shirt' },
];

export default function MedidasScreen() {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const setField = (k: string, v: string) => setValues({ ...values, [k]: v });

  const save = async () => {
    const payload: Record<string, number | string> = {
      date: new Date().toISOString().split('T')[0],
    };
    let hasAny = false;
    for (const f of FIELDS) {
      const raw = values[f.key];
      if (raw && raw.trim() !== '') {
        const num = parseFloat(raw.replace(',', '.'));
        if (!isNaN(num) && num > 0) {
          payload[f.key] = num;
          hasAny = true;
        }
      }
    }
    if (notes.trim()) payload.notes = notes.trim();
    if (!hasAny) {
      Alert.alert('Preencha algo', 'Informe pelo menos uma medida para salvar.');
      return;
    }
    setSaving(true);
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/measurements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        Alert.alert('Salvo!', 'Suas medidas foram registradas.', [
          { text: 'OK', onPress: () => router.back() },
        ]);
      } else {
        Alert.alert('Erro', 'Falha ao salvar medidas.');
      }
    } catch { Alert.alert('Erro', 'Falha ao salvar medidas.'); }
    setSaving(false);
  };

  return (
    <SafeScreen includeBottom>
      <LinearGradient colors={['#020617', '#000000', '#020617']} style={StyleSheet.absoluteFill} />
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <View style={s.headerRow}>
          <TouchableOpacity onPress={() => router.back()} style={s.iconBtn} testID="med-back">
            <Ionicons name="chevron-back" size={22} color="#FFF" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Medidas Corporais</Text>
            <Text style={s.subtitle}>Registro do dia</Text>
          </View>
        </View>

        <Text style={s.sectionLabel}>MEDIDAS</Text>
        <View style={s.grid}>
          {FIELDS.map((f) => (
            <View key={f.key} style={s.fieldCard}>
              <View style={s.fieldHead}>
                <View style={s.fieldIcon}>
                  <Ionicons name={f.icon} size={14} color="#00E5FF" />
                </View>
                <Text style={s.fieldLbl}>{f.label}</Text>
              </View>
              <View style={s.fieldRow}>
                <TextInput
                  style={s.input}
                  keyboardType="decimal-pad"
                  value={values[f.key] || ''}
                  onChangeText={(v) => setField(f.key, v)}
                  placeholder="—"
                  placeholderTextColor="#52525B"
                  testID={`med-${f.key}`}
                />
                <Text style={s.suffix}>{f.suffix}</Text>
              </View>
            </View>
          ))}
        </View>

        <Text style={s.sectionLabel}>ANOTAÇÕES (opcional)</Text>
        <TextInput
          style={s.notes}
          value={notes} onChangeText={setNotes}
          placeholder="Ex.: após café da manhã, em jejum…"
          placeholderTextColor="#52525B"
          multiline
          testID="med-notes"
        />

        <TouchableOpacity
          onPress={save}
          disabled={saving}
          style={s.saveBtn}
          testID="med-save"
        >
          <Ionicons name="save" size={16} color="#000" />
          <Text style={s.saveBtnText}>{saving ? 'Salvando…' : 'Salvar Medidas'}</Text>
        </TouchableOpacity>

        <View style={{ height: 50 }} />
      </ScrollView>
    </SafeScreen>
  );
}

const s = StyleSheet.create({
  scroll: { padding: 20, paddingBottom: 30 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20 },
  iconBtn: {
    width: 42, height: 42, borderRadius: 14, borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)', backgroundColor: 'rgba(255,255,255,0.04)',
    alignItems: 'center', justifyContent: 'center',
  },
  title: { color: '#FFF', fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  subtitle: { color: '#00E5FF', fontSize: 10, fontWeight: '800', letterSpacing: 0.8, marginTop: 2 },
  sectionLabel: { color: '#71717A', fontSize: 10, fontWeight: '800', letterSpacing: 1.5, marginBottom: 10, marginTop: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  fieldCard: {
    width: '48%',
    padding: 12, borderRadius: 14,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  fieldHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  fieldIcon: {
    width: 24, height: 24, borderRadius: 8,
    backgroundColor: 'rgba(0,229,255,0.12)',
    borderWidth: 1, borderColor: 'rgba(0,229,255,0.30)',
    alignItems: 'center', justifyContent: 'center',
  },
  fieldLbl: { color: '#A1A1AA', fontSize: 11, fontWeight: '800' },
  fieldRow: {
    flexDirection: 'row', alignItems: 'center',
    borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(0,0,0,0.30)',
    paddingHorizontal: 10,
  },
  input: { flex: 1, color: '#FFF', fontSize: 16, fontWeight: '800', paddingVertical: Platform.OS === 'ios' ? 10 : 6 },
  suffix: { color: '#71717A', fontSize: 11, fontWeight: '700' },
  notes: {
    color: '#FFF', fontSize: 13,
    borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(0,0,0,0.30)',
    padding: 14, minHeight: 90, textAlignVertical: 'top',
  },
  saveBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#00F5B0', paddingVertical: 14, borderRadius: 14, marginTop: 22,
  },
  saveBtnText: { color: '#000', fontSize: 14, fontWeight: '900' },
});
