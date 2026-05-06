import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface CalendarDay { date: string; count: number; volume: number }
interface WeekDay { date: string; weekday: string; trained: boolean; is_today: boolean }
interface RecoveryItem {
  muscle: string;
  label: string;
  status: 'fresh' | 'resting' | 'ready';
  hours_ago: number | null;
  recovery_hours: number;
  ready_in_hours: number;
}
interface PulseData {
  weeks: number;
  calendar: CalendarDay[];
  weekly_streak: WeekDay[];
  recovery: RecoveryItem[];
  trained_days_count: number;
  total_days: number;
}

function heatColor(count: number): string {
  if (count === 0) return '#1F1F22';
  if (count === 1) return '#3B82F6'; // blue medium
  if (count === 2) return '#60A5FA'; // lighter
  return '#FFFFFF'; // 3+ heavy day
}

function fmtHours(hrs: number | null): string {
  if (hrs == null) return '—';
  if (hrs < 1) return 'agora';
  if (hrs < 24) return `${Math.round(hrs)}h`;
  const d = Math.floor(hrs / 24);
  return `${d}d`;
}

// ===== Calendar Heatmap (12 weeks x 7 days) =====
function CalendarHeatmap({ data, weeks }: { data: CalendarDay[]; weeks: number }) {
  // Group into weeks. Each column = 1 week.
  const cols: CalendarDay[][] = [];
  for (let i = 0; i < weeks; i++) {
    cols.push(data.slice(i * 7, (i + 1) * 7));
  }
  const cellSize = 12;
  const gap = 3;
  const W = cols.length * (cellSize + gap);
  const H = 7 * (cellSize + gap);
  return (
    <View style={{ alignItems: 'center' }}>
      <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {cols.map((week, ci) =>
          week.map((day, ri) => (
            <Rect
              key={`${ci}-${ri}`}
              x={ci * (cellSize + gap)}
              y={ri * (cellSize + gap)}
              width={cellSize}
              height={cellSize}
              rx={2}
              fill={heatColor(day.count)}
            />
          )),
        )}
      </Svg>
      <View style={styles.heatLegend}>
        <Text style={styles.legendTxt}>Menos</Text>
        {[0, 1, 2, 3].map((c) => (
          <View key={c} style={[styles.legendDot, { backgroundColor: heatColor(c) }]} />
        ))}
        <Text style={styles.legendTxt}>Mais</Text>
      </View>
    </View>
  );
}

// ===== Weekly Streak (7 dots) =====
function WeeklyStreak({ days }: { days: WeekDay[] }) {
  return (
    <View style={styles.weekRow}>
      {days.map((d, i) => (
        <View key={i} style={styles.weekItem}>
          <View
            style={[
              styles.weekDot,
              d.trained && styles.weekDotOn,
              d.is_today && styles.weekDotToday,
            ]}
          >
            {d.trained ? (
              <Ionicons name="checkmark" size={14} color="#000" />
            ) : (
              <Text style={styles.weekDotEmpty}>•</Text>
            )}
          </View>
          <Text style={[styles.weekLabel, d.is_today && { color: '#FFFFFF', fontWeight: '900' }]}>
            {d.weekday[0]}
          </Text>
        </View>
      ))}
    </View>
  );
}

// ===== Recovery Status =====
const STATUS_META: Record<RecoveryItem['status'], { color: string; label: string; bg: string }> = {
  ready: { color: '#22C55E', label: 'Pronto', bg: '#0E2D17' },
  resting: { color: '#FACC15', label: 'Descansando', bg: '#2D2611' },
  fresh: { color: '#71717A', label: 'Fresco', bg: '#1A1A1D' },
};

function RecoveryGrid({ items }: { items: RecoveryItem[] }) {
  // Show only top muscle groups in 2 columns
  const top = items.filter((r) => ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes'].includes(r.muscle));
  return (
    <View style={styles.recoveryGrid}>
      {top.map((r) => {
        const meta = STATUS_META[r.status];
        return (
          <View key={r.muscle} style={[styles.recoveryItem, { backgroundColor: meta.bg, borderColor: meta.color + '60' }]}>
            <View style={styles.recoveryHead}>
              <Text style={styles.recoveryName}>{r.label}</Text>
              <View style={[styles.statusPill, { backgroundColor: meta.color }]}>
                <Text style={styles.statusPillText}>
                  {r.status === 'ready' ? '✓' : r.status === 'resting' ? '⏳' : '·'}
                </Text>
              </View>
            </View>
            <Text style={[styles.recoverySub, { color: meta.color }]}>
              {r.status === 'ready' && r.hours_ago !== null ? `Pronto há ${fmtHours(r.hours_ago - r.recovery_hours)}` : ''}
              {r.status === 'resting' ? `Pronto em ${fmtHours(r.ready_in_hours)}` : ''}
              {r.status === 'fresh' ? 'Sem treino recente' : ''}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

// ===== Main Component =====
export default function TrainingPulse() {
  const [data, setData] = useState<PulseData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    load();
  }, []);

  const load = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const res = await fetch(`${BACKEND_URL}/api/dashboard/training-pulse?weeks=12`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) setData(await res.json());
    } catch (e) {
      console.log('pulse err', e);
    } finally {
      setLoading(false);
    }
  };

  if (loading || !data) {
    return (
      <View style={[styles.card, { alignItems: 'center', padding: 30 }]}>
        <ActivityIndicator color="#FFFFFF" />
      </View>
    );
  }

  const trainedThisWeek = data.weekly_streak.filter((d) => d.trained).length;

  return (
    <>
      {/* Weekly Streak Card */}
      <View style={styles.card}>
        <View style={styles.cardHead}>
          <Text style={styles.cardTitle}>Sua Semana</Text>
          <Text style={styles.cardCount}>{trainedThisWeek}/7</Text>
        </View>
        <WeeklyStreak days={data.weekly_streak} />
      </View>

      {/* Recovery Status Card */}
      <View style={styles.card}>
        <View style={styles.cardHead}>
          <Text style={styles.cardTitle}>Recuperação Muscular</Text>
          <Ionicons name="pulse" size={16} color="#A1A1AA" />
        </View>
        <RecoveryGrid items={data.recovery} />
      </View>

      {/* Calendar Heatmap Card */}
      <View style={styles.card}>
        <View style={styles.cardHead}>
          <Text style={styles.cardTitle}>Histórico de Treinos</Text>
          <Text style={styles.cardCount}>
            {data.trained_days_count} dias
          </Text>
        </View>
        <Text style={styles.heatSub}>Últimas 12 semanas</Text>
        <CalendarHeatmap data={data.calendar} weeks={data.weeks} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#0A0A0A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1F1F22',
    padding: 16,
    marginHorizontal: 20,
    marginBottom: 12,
  },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  cardTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  cardCount: { color: '#A1A1AA', fontSize: 12, fontWeight: '700' },

  // Weekly streak
  weekRow: { flexDirection: 'row', justifyContent: 'space-between' },
  weekItem: { alignItems: 'center', gap: 4 },
  weekDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1F1F22',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#27272A',
  },
  weekDotOn: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  weekDotToday: { borderColor: '#FACC15', borderWidth: 2 },
  weekDotEmpty: { color: '#52525B', fontSize: 16, fontWeight: '900', marginTop: -2 },
  weekLabel: { color: '#71717A', fontSize: 10, fontWeight: '700' },

  // Recovery
  recoveryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  recoveryItem: {
    width: '48%',
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    minHeight: 64,
  },
  recoveryHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  recoveryName: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  statusPill: { width: 20, height: 20, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  statusPillText: { color: '#000', fontSize: 11, fontWeight: '900' },
  recoverySub: { fontSize: 10, fontWeight: '600' },

  // Heatmap
  heatSub: { color: '#71717A', fontSize: 11, marginBottom: 8, fontWeight: '600' },
  heatLegend: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10 },
  legendTxt: { color: '#71717A', fontSize: 10, fontWeight: '600' },
  legendDot: { width: 10, height: 10, borderRadius: 2 },
});
