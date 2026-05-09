import { Modal, View, Text, StyleSheet, TouchableOpacity, ScrollView, Share, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import Confetti from './Confetti';
import { haptic } from '../lib/haptic';

interface PRHit {
  exercise_name: string;
  type: 'weight' | 'e1rm';
  new_value: number;
  previous_value: number;
  reps: number;
}

interface Props {
  visible: boolean;
  prs: PRHit[];
  onClose: () => void;
}

export default function PRCelebrationModal({ visible, prs, onClose }: Props) {
  useEffect(() => {
    if (visible && prs.length > 0) haptic.success();
  }, [visible, prs.length]);

  if (!visible || !prs || prs.length === 0) return null;
  const isPlural = prs.length > 1;

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Confetti fireKey={visible ? 'show' : 'hide'} count={50} />
        <View style={styles.card}>
          {/* Confetti emoji header */}
          <Text style={styles.emoji}>🏆</Text>
          <Text style={styles.bigTitle}>
            {isPlural ? `${prs.length} NOVOS RECORDES!` : 'NOVO RECORDE!'}
          </Text>
          <Text style={styles.subtitle}>Você foi além do que já tinha feito 💪</Text>

          <ScrollView style={{ maxHeight: 260, marginTop: 18 }} showsVerticalScrollIndicator={false}>
            {prs.map((pr, i) => {
              const diff = pr.new_value - pr.previous_value;
              return (
                <View key={i} style={styles.prRow} testID={`pr-row-${i}`}>
                  <View style={styles.prIconBox}>
                    <Ionicons
                      name={pr.type === 'weight' ? 'barbell' : 'rocket'}
                      size={18}
                      color="#FFD400"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.prExercise} numberOfLines={1}>{pr.exercise_name}</Text>
                    <Text style={styles.prSub}>
                      {pr.type === 'weight'
                        ? `${pr.new_value}kg × ${pr.reps} reps`
                        : `1RM estimado: ${pr.new_value}kg`}
                    </Text>
                  </View>
                  <View style={styles.prDelta}>
                    <Text style={styles.prDeltaText}>
                      {pr.previous_value > 0 ? `+${diff.toFixed(diff % 1 === 0 ? 0 : 1)}${pr.type === 'weight' ? 'kg' : 'kg'}` : 'NOVO!'}
                    </Text>
                  </View>
                </View>
              );
            })}
          </ScrollView>

          <View style={{ flexDirection: 'row', gap: 8, width: '100%', marginTop: 18 }}>
            <TouchableOpacity testID="pr-share-btn" onPress={async () => {
              haptic.success();
              const lines = prs.map(pr => `\u{1F3CB}\u{FE0F} ${pr.exercise_name}: ${pr.type === 'weight' ? `${pr.new_value}kg \u00D7 ${pr.reps} reps` : `1RM ${pr.new_value}kg`}`).join('\n');
              const text = `\u{1F3C6} NOVO RECORDE PESSOAL!\n\n${lines}\n\n\u{1F4AA} Treinando com VythaLab`;
              try {
                if (Platform.OS === 'web') {
                  if ((navigator as any).share) {
                    await (navigator as any).share({ text, title: 'Meu PR no VythaLab' });
                  } else {
                    await navigator.clipboard.writeText(text);
                    alert('Texto copiado! Cole no Instagram, WhatsApp ou onde quiser.');
                  }
                } else {
                  await Share.share({ message: text, title: 'Meu PR no VythaLab' });
                }
              } catch {}
            }} style={[styles.btn, { flex: 1, backgroundColor: '#27272A', flexDirection: 'row', justifyContent: 'center', gap: 6 }]}>
              <Ionicons name="share-social" size={16} color="#FFF" />
              <Text style={[styles.btnText, { color: '#FFF' }]}>Compartilhar</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="pr-celebrate-close" onPress={onClose} style={[styles.btn, { flex: 1, marginTop: 0 }]}>
              <Text style={styles.btnText}>Continuar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 380, backgroundColor: '#0A0A0A', borderRadius: 20, padding: 24, borderWidth: 2, borderColor: '#FFD400', alignItems: 'center' },
  emoji: { fontSize: 64, marginBottom: 4 },
  bigTitle: { color: '#FFD400', fontSize: 22, fontWeight: '900', textAlign: 'center', letterSpacing: -0.3 },
  subtitle: { color: '#A1A1AA', fontSize: 13, textAlign: 'center', marginTop: 6, fontWeight: '600' },
  prRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#121214', borderRadius: 12, padding: 12, marginBottom: 8, gap: 12, borderWidth: 1, borderColor: '#27272A' },
  prIconBox: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#332B05', alignItems: 'center', justifyContent: 'center' },
  prExercise: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  prSub: { color: '#71717A', fontSize: 11, marginTop: 2 },
  prDelta: { backgroundColor: '#FFD400', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 },
  prDeltaText: { color: '#000', fontSize: 12, fontWeight: '900' },
  btn: { width: '100%', backgroundColor: '#FFF', paddingVertical: 14, borderRadius: 12, marginTop: 18, alignItems: 'center' },
  btnText: { color: '#000', fontSize: 14, fontWeight: '900' },
});
