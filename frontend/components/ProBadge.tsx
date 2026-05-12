import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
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
      <Text style={[styles.text, isMd && styles.textMd]}>+</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  badge: {
    width: 20, height: 20, borderRadius: 10,
    backgroundColor: '#FBBF24',
    alignItems: 'center', justifyContent: 'center',
  },
  md: { width: 28, height: 28, borderRadius: 14 },
  text: { color: '#000000', fontSize: 14, fontWeight: '900', lineHeight: 15 },
  textMd: { fontSize: 18, lineHeight: 19 },
});
