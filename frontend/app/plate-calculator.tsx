import { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import SafeScreen from '../components/SafeScreen';
import PlateBarView from '../components/PlateBarView';
import {
  BARS,
  calculatePlates,
  plateListString,
  PLATE_COLORS,
  DEFAULT_PLATES_KG,
} from '../lib/plateCalculator';

export default function PlateCalculatorScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ weight?: string; bar?: string }>();
  const [weightStr, setWeightStr] = useState<string>(params.weight ? String(params.weight) : '60');
  const [barId, setBarId] = useState<string>(params.bar || 'olympic');
  const totalWeight = parseFloat(weightStr.replace(',', '.')) || 0;
  const bar = BARS.find((b) => b.id === barId) || BARS[0];

  const result = useMemo(
    () => calculatePlates(totalWeight, bar.weight, DEFAULT_PLATES_KG),
    [totalWeight, bar],
  );

  const adjust = (delta: number) => {
    const next = Math.max(0, totalWeight + delta);
    setWeightStr(String(next));
  };

  return (
    <SafeScreen includeBottom>
      <View style={styles.headerBar}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="close" size={26} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Calculadora de Anilhas</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Weight input */}
        <View style={styles.weightCard}>
          <Text style={styles.weightLabel}>Peso desejado</Text>
          <View style={styles.weightRow}>
            <TouchableOpacity onPress={() => adjust(-2.5)} style={styles.adjBtn}>
              <Text style={styles.adjText}>−</Text>
            </TouchableOpacity>
            <TextInput
              style={styles.weightInput}
              value={weightStr}
              onChangeText={setWeightStr}
              keyboardType="decimal-pad"
              selectTextOnFocus
              testID="plate-weight-input"
            />
            <Text style={styles.kg}>kg</Text>
            <TouchableOpacity onPress={() => adjust(2.5)} style={styles.adjBtn}>
              <Text style={styles.adjText}>+</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.quickRow}>
            {[20, 40, 60, 80, 100, 120].map((q) => (
              <TouchableOpacity
                key={q}
                onPress={() => setWeightStr(String(q))}
                style={[styles.quickPill, totalWeight === q && styles.quickPillActive]}
              >
                <Text
                  style={[
                    styles.quickPillText,
                    totalWeight === q && styles.quickPillTextActive,
                  ]}
                >
                  {q}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Bar selector */}
        <Text style={styles.sectionTitle}>Tipo da barra</Text>
        <View style={styles.barRow}>
          {BARS.map((b) => (
            <TouchableOpacity
              key={b.id}
              onPress={() => setBarId(b.id)}
              style={[styles.barPill, barId === b.id && styles.barPillActive]}
            >
              <Text
                style={[
                  styles.barPillText,
                  barId === b.id && styles.barPillTextActive,
                ]}
              >
                {b.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Visual bar */}
        <View style={styles.barViewBox}>
          {totalWeight >= bar.weight ? (
            <PlateBarView plates={result.plates} barLabel={`Barra ${bar.weight}kg`} />
          ) : (
            <View style={styles.emptyBar}>
              <Ionicons name="warning-outline" size={28} color="#FACC15" />
              <Text style={styles.emptyBarText}>
                Peso menor que a barra ({bar.weight}kg).
              </Text>
              <Text style={styles.emptyBarSub}>Use halteres ou aumente o peso.</Text>
            </View>
          )}
        </View>

        {/* Result */}
        {totalWeight >= bar.weight && (
          <View style={styles.resultCard}>
            <View style={styles.resultRow}>
              <Text style={styles.resultLabel}>Por lado</Text>
              <Text style={styles.resultValue}>{parseFloat(result.perSide.toFixed(2)).toString()} kg</Text>
            </View>
            <View style={styles.resultDivider} />
            <Text style={styles.resultLabel}>Anilhas (cada lado)</Text>
            {result.plates.length === 0 ? (
              <Text style={styles.noPlates}>Sem anilhas — só a barra.</Text>
            ) : (
              result.plates.map((p) => {
                const c = PLATE_COLORS[p.weight] || { bg: '#FFF', text: '#000' };
                return (
                  <View key={p.weight} style={styles.plateRow}>
                    <View style={[styles.plateChip, { backgroundColor: c.bg }]}>
                      <Text style={[styles.plateChipText, { color: c.text }]}>
                        {p.weight}
                      </Text>
                    </View>
                    <Text style={styles.plateRowText}>×{p.count}</Text>
                  </View>
                );
              })
            )}
            <View style={styles.summaryLine}>
              <Text style={styles.summaryText}>{plateListString(result.plates)}</Text>
            </View>
            {!result.valid && result.closestAchievable !== undefined && (
              <View style={styles.warnBox}>
                <Ionicons name="alert-circle" size={16} color="#FACC15" />
                <Text style={styles.warnText}>
                  Não dá com anilhas padrão. Mais próximo:{' '}
                  <Text style={{ fontWeight: '900' }}>
                    {result.closestAchievable} kg
                  </Text>
                </Text>
              </View>
            )}
          </View>
        )}

        <Text style={styles.tip}>
          🎨 Cores seguem padrão IPF (vermelho 25, azul 20, amarelo 15, verde 10,
          branco 5, preto 2.5, prata 1.25).
        </Text>
      </ScrollView>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  scroll: { paddingHorizontal: 16, paddingBottom: 32 },

  weightCard: {
    backgroundColor: '#0A0A0A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1F1F22',
    padding: 18,
    marginTop: 8,
  },
  weightLabel: {
    color: '#A1A1AA',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  weightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  adjBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1F1F22',
    justifyContent: 'center',
    alignItems: 'center',
  },
  adjText: { color: '#FFFFFF', fontSize: 24, fontWeight: '800' },
  weightInput: {
    color: '#FFFFFF',
    fontSize: 48,
    fontWeight: '900',
    letterSpacing: -1,
    textAlign: 'center',
    minWidth: 120,
    paddingVertical: 4,
  },
  kg: { color: '#71717A', fontSize: 18, fontWeight: '700' },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 14,
    justifyContent: 'center',
  },
  quickPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#1F1F22',
  },
  quickPillActive: { backgroundColor: '#FFFFFF' },
  quickPillText: { color: '#A1A1AA', fontSize: 13, fontWeight: '700' },
  quickPillTextActive: { color: '#000000' },

  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    marginTop: 22,
    marginBottom: 8,
  },
  barRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  barPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#0A0A0A',
    borderWidth: 1,
    borderColor: '#27272A',
  },
  barPillActive: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  barPillText: { color: '#A1A1AA', fontSize: 12, fontWeight: '700' },
  barPillTextActive: { color: '#000000' },

  barViewBox: {
    marginTop: 18,
    backgroundColor: '#0A0A0A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1F1F22',
    paddingVertical: 18,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 200,
    overflow: 'hidden',
  },
  emptyBar: { alignItems: 'center', padding: 20, gap: 6 },
  emptyBarText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  emptyBarSub: { color: '#71717A', fontSize: 12 },

  resultCard: {
    marginTop: 16,
    backgroundColor: '#0A0A0A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1F1F22',
    padding: 16,
  },
  resultRow: { flexDirection: 'row', justifyContent: 'space-between' },
  resultLabel: {
    color: '#71717A',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  resultValue: { color: '#FFFFFF', fontSize: 18, fontWeight: '900' },
  resultDivider: { height: 1, backgroundColor: '#1F1F22', marginVertical: 12 },
  plateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  plateChip: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  plateChipText: { fontSize: 13, fontWeight: '900' },
  plateRowText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  noPlates: { color: '#71717A', fontSize: 13, marginTop: 8 },
  summaryLine: {
    marginTop: 12,
    backgroundColor: '#1F1F22',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  summaryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    fontFamily: 'monospace',
    letterSpacing: 0.5,
  },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    backgroundColor: '#FACC1520',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FACC1540',
  },
  warnText: { flex: 1, color: '#FACC15', fontSize: 12, fontWeight: '600' },
  tip: { color: '#52525B', fontSize: 11, marginTop: 18, textAlign: 'center', lineHeight: 16 },
});
