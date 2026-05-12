/**
 * VythaLab — Registrar Medidas Corporais.
 *
 * Schema (matches backend BodyMeasurement):
 *   weight, body_fat, muscle_mass (free for all)
 *   biceps, chest, waist, thighs, shoulders, calves (PRO-only)
 *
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
import { useAuth } from '../context/AuthContext';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

type Field = {
  key: string;
  label: string;
  suffix: string;
  icon: keyof typeof import('@expo/vector-icons/Ionicons').glyphMap;
  pro: boolean;
};

const FREE_FIELDS: Field[] = [
  { key: 'weight',      label: 'Peso',           suffix: 'kg', icon: 'scale',     pro: false },
  { key: 'body_fat',    label: 'Gordura',        suffix: '%',  icon: 'analytics', pro: false },
  { key: 'muscle_mass', label: 'Massa Muscular', suffix: 'kg', icon: 'fitness',   pro: false },
];

const PRO_FIELDS: Field[] = [
  { key: 'biceps',    label: 'Bíceps',     suffix: 'cm', icon: 'barbell',  pro: true },
  { key: 'chest',     label: 'Peito',      suffix: 'cm', icon: 'expand',   pro: true },
  { key: 'shoulders', label: 'Ombros',     suffix: 'cm', icon: 'body',     pro: true },
  { key: 'waist',     label: 'Cintura',    suffix: 'cm', icon: 'resize',   pro: true },
  { key: 'thighs',    label: 'Coxas',      suffix: 'cm', icon: 'walk',     pro: true },
  { key: 'calves',    label: 'Panturrilha',suffix: 'cm', icon: 'footsteps',pro: true },
];

export default function MedidasScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const isPro = !!user?.is_pro;
  const [values, setValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const setField = (k: string, v: string) => setValues({ ...values, [k]: v });

  const save = async () => {
    const payload: Record<string, number | string> = {};
    let hasAny = false;
    for (const f of [...FREE_FIELDS, ...PRO_FIELDS]) {
      if (f.pro && !isPro) continue; // skip PRO fields for free users
      const raw = values[f.key];
      if (raw && raw.trim() !== '') {
        const num = parseFloat(raw.replace(',', '.'));
        if (!isNaN(num) && num > 0) {
          payload[f.key] = num;
          hasAny = true;
        }
      }
    }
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
        Alert.alert('Salvo!', 'Medidas registradas. O gráfico em Progresso será atualizado.', [
          { text: 'OK', onPress: () => router.back() },
        ]);
      } else {
        Alert.alert('Erro', 'Falha ao salvar medidas.');
      }
    } catch { Alert.alert('Erro', 'Falha ao salvar medidas.'); }
    setSaving(false);
  };

  const renderField = (f: Field, locked: boolean) => (
    <View key={f.key} style={[s.fieldCard, locked && s.fieldLocked]}>
      <View style={s.fieldHead}>
        <View style={[s.fieldIcon, locked && s.fieldIconLocked]}>
          <Ionicons name={locked ? 'lock-closed' : f.icon} size={14} color={locked ? '#71717A' : '#00E5FF'} />
        </View>
        <Text style={[s.fieldLbl, locked && { color: '#52525B' }]}>{f.label}</Text>
        {locked && (
          <View style={s.proPill}>
            <Text style={s.proPillText}>PRO</Text>
          </View>
        )}
      </View>
      <View style={[s.fieldRow, locked && { opacity: 0.4 }]}>
        <TextInput
          style={s.input}
          keyboardType="decimal-pad"
          value={values[f.key] || ''}
          onChangeText={(v) => !locked && setField(f.key, v)}
          editable={!locked}
          placeholder={locked ? 'Bloqueado' : '—'}
          placeholderTextColor="#52525B"
          testID={`med-${f.key}`}
        />
        <Text style={s.suffix}>{f.suffix}</Text>
      </View>
    </View>
  );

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

        {/* FREE — basic body composition */}
        <Text style={s.sectionLabel}>COMPOSIÇÃO CORPORAL</Text>
        <View style={s.grid}>
          {FREE_FIELDS.map((f) => renderField(f, false))}
        </View>

        {/* PRO — detailed measurements */}
        <View style={s.proHeaderRow}>
          <Text style={s.sectionLabel}>MEDIDAS MUSCULARES</Text>
          {!isPro && (
            <View style={s.proHeaderPill}>
              <Ionicons name="diamond" size={9} color="#000" />
              <Text style={s.proHeaderText}>PRO</Text>
            </View>
          )}
        </View>
        {!isPro && (
          <TouchableOpacity
            style={s.unlockBanner}
            onPress={() => router.push('/paywall')}
            testID="med-unlock-pro"
          >
            <Ionicons name="lock-closed" size={14} color="#FBBF24" />
            <Text style={s.unlockText}>Desbloqueie medidas musculares com VythaLab+</Text>
            <Ionicons name="chevron-forward" size={14} color="#FBBF24" />
          </TouchableOpacity>
        )}
        <View style={s.grid}>
          {PRO_FIELDS.map((f) => renderField(f, !isPro))}
        </View>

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

  sectionLabel: { color: '#71717A', fontSize: 10, fontWeight: '800', letterSpacing: 1.5, marginBottom: 10, marginTop: 8 },
  proHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22 },
  proHeaderPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999,
    backgroundColor: '#FBBF24', marginTop: 8,
  },
  proHeaderText: { color: '#000', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },

  unlockBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 14, paddingVertical: 10, marginBottom: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(251,191,36,0.06)',
    borderWidth: 1, borderColor: 'rgba(251,191,36,0.30)',
  },
  unlockText: { flex: 1, color: '#FBBF24', fontSize: 11, fontWeight: '700' },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  fieldCard: {
    width: '48%',
    padding: 12, borderRadius: 14,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  fieldLocked: { backgroundColor: 'rgba(255,255,255,0.015)', borderColor: 'rgba(255,255,255,0.04)' },
  fieldHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  fieldIcon: {
    width: 24, height: 24, borderRadius: 8,
    backgroundColor: 'rgba(0,229,255,0.12)',
    borderWidth: 1, borderColor: 'rgba(0,229,255,0.30)',
    alignItems: 'center', justifyContent: 'center',
  },
  fieldIconLocked: { backgroundColor: 'rgba(255,255,255,0.04)', borderColor: 'rgba(255,255,255,0.08)' },
  fieldLbl: { color: '#A1A1AA', fontSize: 11, fontWeight: '800', flex: 1 },
  proPill: {
    paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4,
    backgroundColor: '#FBBF24',
  },
  proPillText: { color: '#000', fontSize: 7, fontWeight: '900', letterSpacing: 0.4 },
  fieldRow: {
    flexDirection: 'row', alignItems: 'center',
    borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(0,0,0,0.30)',
    paddingHorizontal: 10,
  },
  input: { flex: 1, color: '#FFF', fontSize: 16, fontWeight: '800', paddingVertical: Platform.OS === 'ios' ? 10 : 6 },
  suffix: { color: '#71717A', fontSize: 11, fontWeight: '700' },

  saveBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#00F5B0', paddingVertical: 14, borderRadius: 14, marginTop: 22,
  },
  saveBtnText: { color: '#000', fontSize: 14, fontWeight: '900' },
});
