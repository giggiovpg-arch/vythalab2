import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import Svg, { Path, Rect, G } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { MuscleGroup } from '../lib/muscleMapping';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface HeatmapData {
  days: number;
  intensity: Record<MuscleGroup, number>;
  total_sets: Record<MuscleGroup, number>;
  most_trained?: MuscleGroup;
  least_trained?: MuscleGroup;
}

const LABELS: Record<MuscleGroup, string> = {
  chest: 'Peito',
  back: 'Costas',
  shoulders: 'Ombros',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  forearms: 'Antebraços',
  abs: 'Abdômen',
  obliques: 'Oblíquos',
  glutes: 'Glúteos',
  quads: 'Quadríceps',
  hamstrings: 'Posteriores',
  calves: 'Panturrilha',
};

// Heat color: 0 = dark gray, low = pale yellow, high = bright orange/red
function colorFor(intensity: number): string {
  if (intensity <= 0) return '#27272A';
  // 0..1 -> #3F3F46 (cool) -> #FBBF24 (warm) -> #EF4444 (hot)
  if (intensity < 0.4) {
    // gray -> yellow
    const t = intensity / 0.4;
    return mix('#3F3F46', '#FBBF24', t);
  }
  // yellow -> orange -> red
  const t = (intensity - 0.4) / 0.6;
  return mix('#FBBF24', '#EF4444', t);
}

function mix(a: string, b: string, t: number): string {
  const ah = a.replace('#', '');
  const bh = b.replace('#', '');
  const ar = parseInt(ah.slice(0, 2), 16);
  const ag = parseInt(ah.slice(2, 4), 16);
  const ab = parseInt(ah.slice(4, 6), 16);
  const br = parseInt(bh.slice(0, 2), 16);
  const bg = parseInt(bh.slice(2, 4), 16);
  const bb = parseInt(bh.slice(4, 6), 16);
  const rr = Math.round(ar + (br - ar) * t);
  const rg = Math.round(ag + (bg - ag) * t);
  const rb = Math.round(ab + (bb - ab) * t);
  return `#${rr.toString(16).padStart(2, '0')}${rg.toString(16).padStart(2, '0')}${rb.toString(16).padStart(2, '0')}`;
}

interface BodyProps {
  intensity: Record<MuscleGroup, number>;
}

function FrontBody({ intensity }: BodyProps) {
  const i = intensity;
  return (
    <Svg width={170} height={340} viewBox="0 0 170 340">
      {/* head */}
      <Rect x={73} y={6} width={24} height={28} rx={12} fill="#3F3F46" />
      <Rect x={70} y={32} width={30} height={8} rx={3} fill="#3F3F46" />
      {/* shoulders (deltoids front) */}
      <Path d="M40 50 Q 38 70, 50 78 L 70 70 L 70 48 Q 55 42, 40 50 Z" fill={colorFor(i.shoulders || 0)} stroke="#0a0a0a" strokeWidth={1} />
      <Path d="M130 50 Q 132 70, 120 78 L 100 70 L 100 48 Q 115 42, 130 50 Z" fill={colorFor(i.shoulders || 0)} stroke="#0a0a0a" strokeWidth={1} />
      {/* chest (pecs) */}
      <Path d="M70 48 L 100 48 L 100 88 Q 85 92, 70 88 Z" fill={colorFor(i.chest || 0)} stroke="#0a0a0a" strokeWidth={1} />
      <Path d="M85 50 L 85 90" stroke="#0a0a0a" strokeWidth={0.8} />
      {/* biceps */}
      <Path d="M30 78 Q 26 95, 30 115 L 44 115 L 48 80 Z" fill={colorFor(i.biceps || 0)} stroke="#0a0a0a" strokeWidth={1} />
      <Path d="M140 78 Q 144 95, 140 115 L 126 115 L 122 80 Z" fill={colorFor(i.biceps || 0)} stroke="#0a0a0a" strokeWidth={1} />
      {/* forearms */}
      <Path d="M28 118 Q 22 135, 26 160 L 42 160 L 44 118 Z" fill={colorFor(i.forearms || 0)} stroke="#0a0a0a" strokeWidth={1} />
      <Path d="M142 118 Q 148 135, 144 160 L 128 160 L 126 118 Z" fill={colorFor(i.forearms || 0)} stroke="#0a0a0a" strokeWidth={1} />
      {/* abs */}
      <Path d="M72 90 L 98 90 L 98 150 Q 85 152, 72 150 Z" fill={colorFor(i.abs || 0)} stroke="#0a0a0a" strokeWidth={1} />
      <Path d="M85 92 L 85 150" stroke="#0a0a0a" strokeWidth={0.8} />
      <Path d="M72 110 L 98 110" stroke="#0a0a0a" strokeWidth={0.8} />
      <Path d="M72 128 L 98 128" stroke="#0a0a0a" strokeWidth={0.8} />
      {/* obliques */}
      <Path d="M62 92 L 72 90 L 72 145 L 60 140 Z" fill={colorFor(i.obliques || 0)} stroke="#0a0a0a" strokeWidth={1} />
      <Path d="M108 92 L 98 90 L 98 145 L 110 140 Z" fill={colorFor(i.obliques || 0)} stroke="#0a0a0a" strokeWidth={1} />
      {/* hip / waist */}
      <Path d="M60 140 L 110 140 L 108 158 L 62 158 Z" fill="#3F3F46" />
      {/* quads */}
      <Path d="M60 158 Q 55 200, 60 240 L 82 240 L 84 158 Z" fill={colorFor(i.quads || 0)} stroke="#0a0a0a" strokeWidth={1} />
      <Path d="M110 158 Q 115 200, 110 240 L 88 240 L 86 158 Z" fill={colorFor(i.quads || 0)} stroke="#0a0a0a" strokeWidth={1} />
      {/* knee */}
      <Rect x={62} y={240} width={22} height={8} rx={3} fill="#3F3F46" />
      <Rect x={86} y={240} width={22} height={8} rx={3} fill="#3F3F46" />
      {/* calves (front shin) */}
      <Path d="M64 248 L 82 248 L 80 305 Q 70 308, 65 305 Z" fill={colorFor(i.calves || 0)} stroke="#0a0a0a" strokeWidth={1} />
      <Path d="M88 248 L 106 248 L 105 305 Q 95 308, 90 305 Z" fill={colorFor(i.calves || 0)} stroke="#0a0a0a" strokeWidth={1} />
      {/* feet */}
      <Rect x={62} y={305} width={20} height={10} rx={3} fill="#27272A" />
      <Rect x={88} y={305} width={20} height={10} rx={3} fill="#27272A" />
    </Svg>
  );
}

function BackBody({ intensity }: BodyProps) {
  const i = intensity;
  return (
    <Svg width={170} height={340} viewBox="0 0 170 340">
      <Rect x={73} y={6} width={24} height={28} rx={12} fill="#3F3F46" />
      <Rect x={70} y={32} width={30} height={8} rx={3} fill="#3F3F46" />
      {/* shoulders (rear deltoids) */}
      <Path d="M40 50 Q 38 70, 50 78 L 70 70 L 70 48 Q 55 42, 40 50 Z" fill={colorFor(i.shoulders || 0)} stroke="#0a0a0a" strokeWidth={1} />
      <Path d="M130 50 Q 132 70, 120 78 L 100 70 L 100 48 Q 115 42, 130 50 Z" fill={colorFor(i.shoulders || 0)} stroke="#0a0a0a" strokeWidth={1} />
      {/* upper traps + back */}
      <Path d="M70 48 L 100 48 L 102 75 L 68 75 Z" fill={colorFor((i.back || 0) * 0.9)} stroke="#0a0a0a" strokeWidth={1} />
      {/* lats / back */}
      <Path d="M68 75 L 102 75 L 108 145 Q 85 150, 62 145 Z" fill={colorFor(i.back || 0)} stroke="#0a0a0a" strokeWidth={1} />
      <Path d="M85 75 L 85 145" stroke="#0a0a0a" strokeWidth={0.8} />
      {/* triceps */}
      <Path d="M30 78 Q 26 95, 30 115 L 44 115 L 48 80 Z" fill={colorFor(i.triceps || 0)} stroke="#0a0a0a" strokeWidth={1} />
      <Path d="M140 78 Q 144 95, 140 115 L 126 115 L 122 80 Z" fill={colorFor(i.triceps || 0)} stroke="#0a0a0a" strokeWidth={1} />
      {/* forearms */}
      <Path d="M28 118 Q 22 135, 26 160 L 42 160 L 44 118 Z" fill={colorFor(i.forearms || 0)} stroke="#0a0a0a" strokeWidth={1} />
      <Path d="M142 118 Q 148 135, 144 160 L 128 160 L 126 118 Z" fill={colorFor(i.forearms || 0)} stroke="#0a0a0a" strokeWidth={1} />
      {/* glutes */}
      <Path d="M62 145 L 108 145 L 110 178 Q 85 184, 60 178 Z" fill={colorFor(i.glutes || 0)} stroke="#0a0a0a" strokeWidth={1} />
      <Path d="M85 147 L 85 182" stroke="#0a0a0a" strokeWidth={0.8} />
      {/* hamstrings */}
      <Path d="M60 180 Q 55 210, 60 240 L 82 240 L 84 180 Z" fill={colorFor(i.hamstrings || 0)} stroke="#0a0a0a" strokeWidth={1} />
      <Path d="M110 180 Q 115 210, 110 240 L 88 240 L 86 180 Z" fill={colorFor(i.hamstrings || 0)} stroke="#0a0a0a" strokeWidth={1} />
      <Rect x={62} y={240} width={22} height={8} rx={3} fill="#3F3F46" />
      <Rect x={86} y={240} width={22} height={8} rx={3} fill="#3F3F46" />
      {/* calves (rear) */}
      <Path d="M64 248 L 82 248 L 80 305 Q 70 308, 65 305 Z" fill={colorFor(i.calves || 0)} stroke="#0a0a0a" strokeWidth={1} />
      <Path d="M88 248 L 106 248 L 105 305 Q 95 308, 90 305 Z" fill={colorFor(i.calves || 0)} stroke="#0a0a0a" strokeWidth={1} />
      <Rect x={62} y={305} width={20} height={10} rx={3} fill="#27272A" />
      <Rect x={88} y={305} width={20} height={10} rx={3} fill="#27272A" />
    </Svg>
  );
}

interface HeatmapProps {
  days?: number;
}

export default function MuscleHeatmap({ days = 7 }: HeatmapProps) {
  const [data, setData] = useState<HeatmapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'front' | 'back'>('front');

  useEffect(() => {
    load();
  }, [days]);

  const load = async () => {
    try {
      setLoading(true);
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/progress/muscle-heatmap?days=${days}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        setData(await res.json());
      }
    } catch (e) {
      console.log('heatmap err', e);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.card, { alignItems: 'center', padding: 30 }]}>
        <ActivityIndicator color="#FFFFFF" />
      </View>
    );
  }

  const intensity = data?.intensity || ({} as Record<MuscleGroup, number>);
  const totalSets = data?.total_sets || ({} as Record<MuscleGroup, number>);
  // Show ALL 12 muscles sorted by sets desc (trained first), then untrained
  const allMuscles = (Object.keys(LABELS) as MuscleGroup[])
    .map((m) => [m, totalSets[m] || 0] as [MuscleGroup, number])
    .sort((a, b) => b[1] - a[1]);
  const trainedCount = allMuscles.filter(([, v]) => v > 0).length;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Mapa de Calor Muscular</Text>
          <Text style={styles.subtitle}>
            {days >= 365 ? 'Último ano' : `Últimos ${days} dias`}
          </Text>
        </View>
        <View style={styles.toggle}>
          <TouchableOpacity
            testID="heatmap-front-btn"
            onPress={() => setView('front')}
            style={[styles.tabBtn, view === 'front' && styles.tabBtnActive]}
          >
            <Text style={[styles.tabText, view === 'front' && styles.tabTextActive]}>Frente</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="heatmap-back-btn"
            onPress={() => setView('back')}
            style={[styles.tabBtn, view === 'back' && styles.tabBtnActive]}
          >
            <Text style={[styles.tabText, view === 'back' && styles.tabTextActive]}>Costas</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.bodyWrap}>
        {view === 'front' ? <FrontBody intensity={intensity} /> : <BackBody intensity={intensity} />}
      </View>

      {/* Legend */}
      <View style={styles.legend}>
        <Text style={styles.legendLabel}>Intensidade:</Text>
        <View style={[styles.legendDot, { backgroundColor: '#27272A' }]} />
        <View style={[styles.legendDot, { backgroundColor: '#FBBF24' }]} />
        <View style={[styles.legendDot, { backgroundColor: '#F97316' }]} />
        <View style={[styles.legendDot, { backgroundColor: '#EF4444' }]} />
        <Text style={styles.legendLabel}>baixa → alta</Text>
      </View>

      {trainedCount > 0 ? (
        <View style={styles.statsRow}>
          {allMuscles.map(([m, sets]) => (
            <View key={m} style={styles.stat}>
              <View style={[styles.statDot, { backgroundColor: colorFor(intensity[m] || 0) }]} />
              <View style={{ flex: 1 }}>
                <Text style={styles.statLabel} numberOfLines={1}>{LABELS[m]}</Text>
                <Text style={styles.statValue}>{sets > 0 ? `${Math.round(sets)} séries` : '—'}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.empty}>
          <Ionicons name="barbell-outline" size={20} color="#71717A" />
          <Text style={styles.emptyText}>Nenhum treino registrado nos últimos {days} dias</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#0A0A0A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1F1F22',
    padding: 16,
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  title: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  subtitle: { color: '#71717A', fontSize: 11, marginTop: 2 },
  toggle: {
    flexDirection: 'row',
    backgroundColor: '#1F1F22',
    borderRadius: 8,
    padding: 3,
    gap: 2,
  },
  tabBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  tabBtnActive: { backgroundColor: '#FFFFFF' },
  tabText: { color: '#A1A1AA', fontSize: 11, fontWeight: '700' },
  tabTextActive: { color: '#000000' },
  bodyWrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: 6,
  },
  legendLabel: { color: '#71717A', fontSize: 10, fontWeight: '600' },
  legendDot: { width: 14, height: 8, borderRadius: 2 },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#1F1F22',
  },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 6, width: '47%' },
  statDot: { width: 10, height: 10, borderRadius: 5 },
  statLabel: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  statValue: { color: '#71717A', fontSize: 10, fontWeight: '500' },
  empty: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, justifyContent: 'center' },
  emptyText: { color: '#71717A', fontSize: 12 },
});
