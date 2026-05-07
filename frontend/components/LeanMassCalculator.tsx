import { useState, useMemo } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, TextInput, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { haptic } from '../lib/haptic';

interface Props {
  visible: boolean;
  onClose: () => void;
  initialWeight?: string;
  initialBodyFat?: string;
}

export default function LeanMassCalculator({ visible, onClose, initialWeight = '', initialBodyFat = '' }: Props) {
  const [weight, setWeight] = useState(initialWeight);
  const [bf, setBf] = useState(initialBodyFat);
  const [activity, setActivity] = useState<'sedentary' | 'light' | 'moderate' | 'high' | 'athlete'>('moderate');

  const ACT_MULT: Record<string, number> = {
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.55,
    high: 1.725,
    athlete: 1.9,
  };
  const ACT_LABEL: Record<string, string> = {
    sedentary: 'Sedentário',
    light: 'Leve (1-3x/sem)',
    moderate: 'Moderado (3-5x/sem)',
    high: 'Alto (6-7x/sem)',
    athlete: 'Atleta (2x/dia)',
  };

  const result = useMemo(() => {
    const w = parseFloat(weight.replace(',', '.'));
    const f = parseFloat(bf.replace(',', '.'));
    if (!w || !f || w <= 0 || f < 0 || f >= 100) return null;
    const lbm = w * (1 - f / 100); // Lean body mass (kg)
    const fatMass = w - lbm;
    // Katch-McArdle BMR
    const bmr = 370 + 21.6 * lbm;
    const tdee = bmr * ACT_MULT[activity];
    // Body fat category (Jackson/Pollock standards, men reference)
    let category = 'Atlético';
    let categoryColor = '#10B981';
    if (f < 6) { category = 'Essencial'; categoryColor = '#EF4444'; }
    else if (f < 14) { category = 'Atlético'; categoryColor = '#10B981'; }
    else if (f < 18) { category = 'Em forma'; categoryColor = '#22C55E'; }
    else if (f < 25) { category = 'Aceitável'; categoryColor = '#F59E0B'; }
    else { category = 'Acima'; categoryColor = '#EF4444'; }
    return {
      lbm: Math.round(lbm * 10) / 10,
      fatMass: Math.round(fatMass * 10) / 10,
      bmr: Math.round(bmr),
      tdee: Math.round(tdee),
      category,
      categoryColor,
    };
  }, [weight, bf, activity]);

  const handleClose = () => {
    haptic.light();
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Massa Magra & TDEE</Text>
              <Text style={styles.sub}>Fórmula Katch-McArdle</Text>
            </View>
            <TouchableOpacity onPress={handleClose} style={styles.closeBtn} testID="close-lbm-calc">
              <Ionicons name="close" size={22} color="#FFF" />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
            <View style={styles.formRow}>
              <View style={styles.formField}>
                <Text style={styles.label}>Peso (kg)</Text>
                <TextInput
                  testID="lbm-weight-input"
                  style={styles.input}
                  placeholder="ex.: 80"
                  placeholderTextColor="#52525B"
                  keyboardType="decimal-pad"
                  value={weight}
                  onChangeText={setWeight}
                />
              </View>
              <View style={styles.formField}>
                <Text style={styles.label}>% Gordura</Text>
                <TextInput
                  testID="lbm-bf-input"
                  style={styles.input}
                  placeholder="ex.: 15"
                  placeholderTextColor="#52525B"
                  keyboardType="decimal-pad"
                  value={bf}
                  onChangeText={setBf}
                />
              </View>
            </View>

            <Text style={styles.label}>Nível de Atividade</Text>
            <View style={styles.actGrid}>
              {(['sedentary', 'light', 'moderate', 'high', 'athlete'] as const).map((a) => (
                <TouchableOpacity
                  key={a}
                  testID={`act-${a}`}
                  onPress={() => { haptic.light(); setActivity(a); }}
                  style={[styles.actPill, activity === a && styles.actPillActive]}
                >
                  <Text style={[styles.actPillText, activity === a && styles.actPillTextActive]}>{ACT_LABEL[a]}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {result ? (
              <View style={styles.resultBox}>
                <View style={styles.resultRow}>
                  <View style={styles.resBig}>
                    <Text style={styles.resBigNum}>{result.lbm}</Text>
                    <Text style={styles.resBigUnit}>kg</Text>
                    <Text style={styles.resBigLab}>Massa Magra</Text>
                  </View>
                  <View style={styles.resBig}>
                    <Text style={[styles.resBigNum, { color: '#A1A1AA' }]}>{result.fatMass}</Text>
                    <Text style={[styles.resBigUnit, { color: '#A1A1AA' }]}>kg</Text>
                    <Text style={styles.resBigLab}>Massa Gorda</Text>
                  </View>
                </View>

                <View style={styles.divider} />

                <View style={styles.resultRow}>
                  <View style={styles.resBox}>
                    <Text style={styles.resBoxLab}>BMR</Text>
                    <Text style={styles.resBoxNum}>{result.bmr}</Text>
                    <Text style={styles.resBoxUnit}>kcal/dia</Text>
                  </View>
                  <View style={styles.resBox}>
                    <Text style={styles.resBoxLab}>TDEE</Text>
                    <Text style={[styles.resBoxNum, { color: '#10B981' }]}>{result.tdee}</Text>
                    <Text style={styles.resBoxUnit}>kcal/dia</Text>
                  </View>
                </View>

                <View style={[styles.catBadge, { borderColor: result.categoryColor + '60' }]}>
                  <View style={[styles.catDot, { backgroundColor: result.categoryColor }]} />
                  <Text style={styles.catText}>Classificação: <Text style={{ fontWeight: '900', color: result.categoryColor }}>{result.category}</Text></Text>
                </View>

                <View style={styles.formulaBox}>
                  <Text style={styles.formulaTitle}>📐 Como é calculado</Text>
                  <Text style={styles.formulaTxt}>• <Text style={styles.formBold}>Massa Magra</Text> = Peso × (1 − %BF/100)</Text>
                  <Text style={styles.formulaTxt}>• <Text style={styles.formBold}>BMR</Text> = 370 + 21.6 × Massa Magra</Text>
                  <Text style={styles.formulaTxt}>• <Text style={styles.formBold}>TDEE</Text> = BMR × multiplicador atividade</Text>
                  <Text style={styles.formulaHint}>A fórmula Katch-McArdle é mais precisa que Mifflin/Harris-Benedict para quem conhece seu % de gordura, pois usa massa magra real.</Text>
                </View>
              </View>
            ) : (
              <View style={styles.empty}>
                <Ionicons name="calculator-outline" size={28} color="#52525B" />
                <Text style={styles.emptyTxt}>Preencha peso e % de gordura para calcular</Text>
              </View>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  card: { backgroundColor: '#0a0a0a', borderTopLeftRadius: 22, borderTopRightRadius: 22, borderColor: '#27272A', borderWidth: 1, padding: 18, maxHeight: '92%' },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  title: { color: '#FFF', fontSize: 20, fontWeight: '900', letterSpacing: -0.4 },
  sub: { color: '#A1A1AA', fontSize: 11, marginTop: 2, fontWeight: '600' },
  closeBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#27272A', alignItems: 'center', justifyContent: 'center' },
  formRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  formField: { flex: 1 },
  label: { color: '#71717A', fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  input: { backgroundColor: '#000', borderColor: '#27272A', borderWidth: 1, borderRadius: 10, padding: 12, color: '#FFF', fontSize: 16, fontWeight: '700' },
  actGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 16 },
  actPill: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: '#27272A', backgroundColor: '#000' },
  actPillActive: { backgroundColor: '#FFF', borderColor: '#FFF' },
  actPillText: { color: '#A1A1AA', fontSize: 11, fontWeight: '700' },
  actPillTextActive: { color: '#000' },
  resultBox: { backgroundColor: '#000', borderColor: '#27272A', borderWidth: 1, borderRadius: 14, padding: 14, marginTop: 4 },
  resultRow: { flexDirection: 'row', gap: 10 },
  resBig: { flex: 1, alignItems: 'center', paddingVertical: 8 },
  resBigNum: { color: '#FFF', fontSize: 32, fontWeight: '900', letterSpacing: -1 },
  resBigUnit: { color: '#FFF', fontSize: 12, fontWeight: '700', marginTop: -4 },
  resBigLab: { color: '#71717A', fontSize: 10, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 4 },
  divider: { height: 1, backgroundColor: '#27272A', marginVertical: 12 },
  resBox: { flex: 1, backgroundColor: '#0a0a0a', borderColor: '#1F1F22', borderWidth: 1, borderRadius: 10, padding: 12, alignItems: 'center' },
  resBoxLab: { color: '#71717A', fontSize: 10, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  resBoxNum: { color: '#FFF', fontSize: 22, fontWeight: '900', marginTop: 4 },
  resBoxUnit: { color: '#52525B', fontSize: 10, fontWeight: '600', marginTop: 2 },
  catBadge: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, borderWidth: 1, marginTop: 12, backgroundColor: 'rgba(255,255,255,0.03)' },
  catDot: { width: 8, height: 8, borderRadius: 4 },
  catText: { color: '#D4D4D8', fontSize: 12, fontWeight: '600' },
  formulaBox: { backgroundColor: 'rgba(59,130,246,0.05)', borderColor: 'rgba(59,130,246,0.2)', borderWidth: 1, borderRadius: 10, padding: 12, marginTop: 12 },
  formulaTitle: { color: '#93C5FD', fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  formulaTxt: { color: '#D4D4D8', fontSize: 12, lineHeight: 18 },
  formBold: { fontWeight: '800', color: '#FFF' },
  formulaHint: { color: '#A1A1AA', fontSize: 11, lineHeight: 16, marginTop: 6, fontStyle: 'italic' },
  empty: { padding: 40, alignItems: 'center', gap: 10 },
  emptyTxt: { color: '#71717A', fontSize: 12, textAlign: 'center' },
});
