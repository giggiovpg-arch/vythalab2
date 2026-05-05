import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

interface Props {
  size?: 'sm' | 'md';
  onPress?: () => void;
}

export default function ProBadge({ size = 'sm', onPress }: Props) {
  const router = useRouter();
  const handle = onPress || (() => router.push('/paywall'));
  const isMd = size === 'md';
  return (
    <TouchableOpacity onPress={handle} style={[styles.badge, isMd && styles.md]} activeOpacity={0.8}>
      <Ionicons name="flash" size={isMd ? 14 : 11} color="#000000" />
      <Text style={[styles.text, isMd && styles.textMd]}>PRO</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    gap: 3,
  },
  md: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, gap: 4 },
  text: { color: '#000000', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  textMd: { fontSize: 12 },
});
