import { Modal, View, Text, StyleSheet, TouchableOpacity } from 'react-native';

interface Props {
  visible: boolean;
  onClose: () => void;
  onSelect: (rpe: number) => void;
}

const RPE_OPTIONS = [
  { value: 6, label: 'Fácil', emoji: '😎', color: '#22C55E', desc: 'Poderia fazer 4+ reps a mais' },
  { value: 7, label: 'Tranquilo', emoji: '🙂', color: '#22C55E', desc: 'Poderia fazer 3 reps a mais' },
  { value: 8, label: 'Difícil', emoji: '😤', color: '#FACC15', desc: 'Poderia fazer 2 reps a mais' },
  { value: 9, label: 'Pesado', emoji: '🥵', color: '#F97316', desc: 'Poderia fazer 1 rep a mais' },
  { value: 10, label: 'Falha', emoji: '🔥', color: '#EF4444', desc: 'Não conseguiria mais nenhuma' },
];

export default function RPESelector({ visible, onClose, onSelect }: Props) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.title}>Como foi essa série?</Text>
          <Text style={styles.subtitle}>RPE — Rate of Perceived Exertion</Text>
          {RPE_OPTIONS.map((opt) => (
            <TouchableOpacity
              key={opt.value}
              testID={`rpe-${opt.value}`}
              onPress={() => {
                onSelect(opt.value);
                onClose();
              }}
              style={styles.option}
              activeOpacity={0.7}
            >
              <View style={[styles.colorBar, { backgroundColor: opt.color }]} />
              <Text style={styles.emoji}>{opt.emoji}</Text>
              <View style={{ flex: 1 }}>
                <View style={styles.optionHead}>
                  <Text style={styles.optLabel}>{opt.label}</Text>
                  <Text style={styles.optValue}>RPE {opt.value}</Text>
                </View>
                <Text style={styles.optDesc}>{opt.desc}</Text>
              </View>
            </TouchableOpacity>
          ))}
          <TouchableOpacity onPress={onClose} style={styles.skipBtn}>
            <Text style={styles.skipText}>Pular</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#0A0A0A',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 12,
    paddingHorizontal: 16,
    paddingBottom: 28,
    borderWidth: 1,
    borderColor: '#1F1F22',
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#27272A', marginBottom: 12 },
  title: { color: '#FFFFFF', fontSize: 18, fontWeight: '900', textAlign: 'center' },
  subtitle: { color: '#71717A', fontSize: 11, textAlign: 'center', marginBottom: 16, fontWeight: '600' },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#121214',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    gap: 12,
    borderWidth: 1,
    borderColor: '#1F1F22',
    overflow: 'hidden',
  },
  colorBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  emoji: { fontSize: 26, marginLeft: 8 },
  optionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  optLabel: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  optValue: { color: '#A1A1AA', fontSize: 11, fontWeight: '700' },
  optDesc: { color: '#71717A', fontSize: 11, marginTop: 2 },
  skipBtn: { paddingVertical: 12, alignItems: 'center', marginTop: 4 },
  skipText: { color: '#71717A', fontSize: 13, fontWeight: '700' },
});
