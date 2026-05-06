import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import SafeScreen from '../components/SafeScreen';

export default function CalendarPlaceholder() {
  const router = useRouter();
  return (
    <SafeScreen includeBottom>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} testID="cal-back-btn">
          <Ionicons name="chevron-back" size={24} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.title}>Calendário</Text>
        <View style={{ width: 24 }} />
      </View>
      <View style={styles.center}>
        <Ionicons name="calendar-outline" size={64} color="#27272A" />
        <Text style={styles.soonTitle}>Em breve</Text>
        <Text style={styles.soonSub}>
          Agende seus treinos, corridas e dias de descanso por dia da semana.
        </Text>
      </View>
    </SafeScreen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#27272A',
  },
  title: { fontSize: 16, fontWeight: '700', color: '#FFF' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  soonTitle: { color: '#FFF', fontSize: 22, fontWeight: '900', marginTop: 16 },
  soonSub: { color: '#A1A1AA', fontSize: 13, textAlign: 'center', marginTop: 8, lineHeight: 19 },
});
