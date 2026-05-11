/**
 * VythaLab — RPE Selector (centered modal, toggle scale, plateau hint).
 * Substitui o bottom-sheet anterior por uma UX mais rápida:
 * grid 5 pills coloridas (6-10) com emoji + descrição contextual
 * + dica de platô quando RPE alto se repete (TODO: integração).
 */
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';

interface Props {
  visible: boolean;
  onClose: () => void;
  onSelect: (rpe: number) => void;
  /** Última RPE registrada deste exercício (para hint de platô) */
  previousRpe?: number;
  /** Quantas vezes esse RPE alto (9+) já foi atingido recentemente */
  recentHighRpeCount?: number;
}

const RPE_OPTIONS = [
  { value: 6, label: 'Fácil',     emoji: '😎', color: '#22C55E', desc: 'Poderia fazer 4+ reps a mais' },
  { value: 7, label: 'Tranquilo', emoji: '🙂', color: '#84CC16', desc: 'Poderia fazer 3 reps a mais' },
  { value: 8, label: 'Difícil',   emoji: '😤', color: '#FACC15', desc: 'Poderia fazer 2 reps a mais' },
  { value: 9, label: 'Pesado',    emoji: '🥵', color: '#F97316', desc: 'Poderia fazer 1 rep a mais' },
  { value: 10, label: 'Falha',    emoji: '🔥', color: '#EF4444', desc: 'Não conseguiria mais nenhuma' },
];

export default function RPESelector({
  visible,
  onClose,
  onSelect,
  previousRpe,
  recentHighRpeCount = 0,
}: Props) {
  const [hovered, setHovered] = useState<number | null>(null);

  // Plateau hint logic: if last 2+ sets at RPE 9+, suggest deload
  const plateauWarning = recentHighRpeCount >= 2;

  const current = hovered ?? previousRpe ?? null;
  const currentOpt = RPE_OPTIONS.find((o) => o.value === current);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
          {/* Close */}
          <TouchableOpacity
            onPress={onClose}
            style={styles.closeBtn}
            testID="rpe-close"
          >
            <Ionicons name="close" size={20} color="#A1A1AA" />
          </TouchableOpacity>

          <Text style={styles.title}>Como foi essa série?</Text>
          <Text style={styles.subtitle}>RPE · Rate of Perceived Exertion</Text>

          {/* Big focused preview */}
          <View style={styles.preview}>
            {currentOpt ? (
              <>
                <Text style={styles.previewEmoji}>{currentOpt.emoji}</Text>
                <Text style={[styles.previewLabel, { color: currentOpt.color }]}>
                  RPE {currentOpt.value} · {currentOpt.label}
                </Text>
                <Text style={styles.previewDesc}>{currentOpt.desc}</Text>
              </>
            ) : (
              <>
                <Text style={styles.previewEmoji}>🤔</Text>
                <Text style={styles.previewHint}>Toque numa pill abaixo</Text>
              </>
            )}
          </View>

          {/* Toggle row of pills */}
          <View style={styles.pillsRow}>
            {RPE_OPTIONS.map((opt) => {
              const active = current === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  testID={`rpe-${opt.value}`}
                  style={[
                    styles.pill,
                    {
                      borderColor: active ? opt.color : '#27272A',
                      backgroundColor: active ? opt.color + '22' : '#121214',
                    },
                  ]}
                  onPress={() => {
                    setHovered(opt.value);
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={styles.pillEmoji}>{opt.emoji}</Text>
                  <Text style={[styles.pillNum, { color: active ? opt.color : '#FFF' }]}>
                    {opt.value}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Plateau warning */}
          {plateauWarning && (
            <View style={styles.plateau}>
              <Ionicons name="warning" size={16} color="#F97316" />
              <Text style={styles.plateauText}>
                Você está há {recentHighRpeCount} séries em RPE 9+. Considere fazer um deload
                de 10–20% na próxima sessão.
              </Text>
            </View>
          )}

          {/* Confirm */}
          <View style={styles.actions}>
            <TouchableOpacity
              onPress={onClose}
              style={styles.skipBtn}
              testID="rpe-skip"
            >
              <Text style={styles.skipText}>Pular</Text>
            </TouchableOpacity>

            <TouchableOpacity
              testID="rpe-confirm"
              style={[
                styles.confirmBtn,
                !current && { opacity: 0.4 },
              ]}
              disabled={!current}
              onPress={() => {
                if (current !== null) {
                  onSelect(current);
                  setHovered(null);
                  onClose();
                }
              }}
              activeOpacity={0.85}
            >
              <Ionicons name="checkmark" color="#000" size={18} />
              <Text style={styles.confirmText}>Confirmar</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#0A0A0A',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#1F1F22',
    padding: 22,
    paddingTop: 26,
  },
  closeBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#121214',
    zIndex: 10,
  },
  title: {
    color: '#FFF',
    fontSize: 20,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  subtitle: {
    color: '#71717A',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 4,
    fontWeight: '700',
    letterSpacing: 0.5,
  },

  preview: {
    backgroundColor: '#121214',
    borderRadius: 18,
    paddingVertical: 18,
    paddingHorizontal: 14,
    marginTop: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1F1F22',
    minHeight: 110,
    justifyContent: 'center',
  },
  previewEmoji: { fontSize: 40 },
  previewLabel: { fontSize: 18, fontWeight: '900', marginTop: 6 },
  previewDesc: { color: '#A1A1AA', fontSize: 12, marginTop: 4, textAlign: 'center' },
  previewHint: { color: '#71717A', fontSize: 13, marginTop: 8, fontWeight: '600' },

  pillsRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 16,
    justifyContent: 'space-between',
  },
  pill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    gap: 4,
  },
  pillEmoji: { fontSize: 20 },
  pillNum: { fontSize: 14, fontWeight: '900' },

  plateau: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: 'rgba(249,115,22,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(249,115,22,0.30)',
    borderRadius: 14,
    padding: 12,
    marginTop: 14,
  },
  plateauText: { flex: 1, color: '#F97316', fontSize: 12, lineHeight: 18, fontWeight: '600' },

  actions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  skipBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    backgroundColor: '#121214',
    borderWidth: 1,
    borderColor: '#27272A',
  },
  skipText: { color: '#A1A1AA', fontWeight: '700', fontSize: 14 },
  confirmBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: '#FFF',
  },
  confirmText: { color: '#000', fontWeight: '900', fontSize: 15 },
});
