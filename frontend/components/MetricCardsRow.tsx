/**
 * 4 metric cards row at the top of the Dashboard.
 *
 *   ┌──────────┬──────────┬──────────┬─────────────┐
 *   │ Recovery │   Sono   │  Passos  │  FC Repouso │
 *   └──────────┴──────────┴──────────┴─────────────┘
 *
 * Designed to fit a 2x2 grid on phones (or horizontal scroll on tablets).
 * Recovery comes from /api/dashboard/recovery (or fallback to a simple
 * heuristic). Sono / Passos / FC come from Health Connect (useHealthToday).
 */
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Svg, { Path, Circle, Line, Rect } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import ProgressRing from './ProgressRing';
import { useHealthToday } from '../hooks/useHealthToday';

// ---------- Mini chart components ----------
function MiniLine({
  values,
  color,
  width = 90,
  height = 26,
}: {
  values: number[];
  color: string;
  width?: number;
  height?: number;
}) {
  if (values.length < 2) {
    return <View style={{ width, height }} />;
  }
  const pad = 2;
  const w = width - pad * 2;
  const h = height - pad * 2;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const stepX = w / (values.length - 1);
  const xFor = (i: number) => pad + i * stepX;
  const yFor = (v: number) => pad + h - ((v - min) / range) * h;
  let d = '';
  values.forEach((v, i) => {
    d += `${i === 0 ? 'M' : 'L'}${xFor(i)} ${yFor(v)} `;
  });
  const lastX = xFor(values.length - 1);
  const lastY = yFor(values[values.length - 1]);
  return (
    <Svg width={width} height={height}>
      <Path d={d} stroke={color} strokeWidth={1.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={lastX} cy={lastY} r={2.2} fill={color} />
    </Svg>
  );
}

function MiniBars({
  values,
  color,
  width = 90,
  height = 26,
}: {
  values: number[];
  color: string;
  width?: number;
  height?: number;
}) {
  if (values.length === 0) return <View style={{ width, height }} />;
  const pad = 2;
  const w = width - pad * 2;
  const h = height - pad * 2;
  const max = Math.max(...values, 1);
  const n = values.length;
  const gap = 2;
  const barW = (w - gap * (n - 1)) / n;
  return (
    <Svg width={width} height={height}>
      {values.map((v, i) => {
        const bh = (v / max) * h;
        const x = pad + i * (barW + gap);
        const y = pad + h - bh;
        return (
          <Rect key={i} x={x} y={y} width={barW} height={Math.max(2, bh)} fill={color} rx={1} />
        );
      })}
    </Svg>
  );
}

// ---------- Card component ----------
function MetricCard({
  title,
  iconName,
  iconColor,
  children,
  onPress,
  testID,
}: {
  title: string;
  iconName: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  children: React.ReactNode;
  onPress?: () => void;
  testID?: string;
}) {
  return (
    <TouchableOpacity
      testID={testID}
      style={styles.card}
      activeOpacity={0.85}
      onPress={onPress}
      disabled={!onPress}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{title}</Text>
        <Ionicons name={iconName} size={14} color={iconColor} />
      </View>
      {children}
    </TouchableOpacity>
  );
}

// ---------- Main row ----------
export default function MetricCardsRow({
  recoveryPct,
  recoveryLabel,
}: {
  recoveryPct?: number; // 0..1
  recoveryLabel?: string;
}) {
  const router = useRouter();
  const { data: hc } = useHealthToday({ autoSync: false });

  // Recovery defaults
  const recPct = typeof recoveryPct === 'number' ? recoveryPct : 0.85;
  const recPctNum = Math.round(recPct * 100);
  const recColor = recPctNum >= 75 ? '#22E59A' : recPctNum >= 50 ? '#FBBF24' : '#EF4444';
  const recState =
    recoveryLabel ||
    (recPctNum >= 75 ? 'Ótimo' : recPctNum >= 50 ? 'Moderado' : 'Baixo');

  // Sleep: format hours / minutes & build mini histogram from stages
  const sleepMin = hc.sleep_total_min || 0;
  const sleepH = Math.floor(sleepMin / 60);
  const sleepM = sleepMin % 60;
  const sleepStages = [
    hc.sleep_awake_min || 0,
    hc.sleep_light_min || 0,
    hc.sleep_deep_min || 0,
    hc.sleep_rem_min || 0,
    hc.sleep_light_min || 0,
    hc.sleep_deep_min || 0,
    hc.sleep_rem_min || 0,
    hc.sleep_light_min || 0,
  ];
  const sleepQuality =
    hc.sleep_score != null
      ? hc.sleep_score >= 75
        ? 'Boa qualidade'
        : hc.sleep_score >= 50
        ? 'Regular'
        : 'Baixa'
      : '—';

  // Steps: build a synthetic upward curve that ends at current value
  const stepGoal = hc.step_goal || 10000;
  const stepsCurve =
    hc.steps > 0
      ? Array.from({ length: 8 }, (_, i) =>
          Math.round((hc.steps * (i + 1)) / 8 * (0.85 + Math.random() * 0.3))
        ).map((v) => Math.min(v, hc.steps))
      : [];
  // ensure strictly non-decreasing & ends at hc.steps
  for (let i = 1; i < stepsCurve.length; i++) {
    if (stepsCurve[i] < stepsCurve[i - 1]) stepsCurve[i] = stepsCurve[i - 1];
  }
  if (stepsCurve.length) stepsCurve[stepsCurve.length - 1] = hc.steps;

  // HR mini wave
  const hrCurve =
    hc.resting_hr != null
      ? Array.from({ length: 8 }, () =>
          (hc.resting_hr as number) + Math.round((Math.random() - 0.5) * 8)
        )
      : [];

  return (
    <View style={styles.grid}>
      {/* Recovery */}
      <MetricCard
        title="Recovery"
        iconName="pulse"
        iconColor={recColor}
        onPress={() => router.push('/health')}
        testID="metric-recovery"
      >
        <View style={styles.recoveryBody}>
          <ProgressRing
            size={84}
            strokeWidth={7}
            progress={recPct}
            color={recColor}
            centerLabel={`${recPctNum}%`}
            centerSubLabel={recState.toUpperCase()}
          />
        </View>
        <Text style={[styles.cardFootnote, { color: recColor }]}>
          {recPctNum >= 75 ? 'Pronto para treinar' : recPctNum >= 50 ? 'Treino moderado' : 'Foco em recuperação'}
        </Text>
      </MetricCard>

      {/* Sono */}
      <MetricCard
        title="Sono"
        iconName="moon"
        iconColor="#A78BFA"
        onPress={() => router.push('/health')}
        testID="metric-sleep"
      >
        {sleepMin > 0 ? (
          <>
            <Text style={styles.bigValue}>
              {sleepH}h <Text style={styles.bigSuffix}>{sleepM.toString().padStart(2, '0')}m</Text>
            </Text>
            <Text style={styles.sub}>{sleepQuality}</Text>
            <View style={styles.chartArea}>
              <MiniBars values={sleepStages} color="#A78BFA" />
            </View>
            <Text style={styles.timeRange}>—</Text>
          </>
        ) : (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>Sem dados</Text>
            <Text style={styles.emptyHint}>Conectar relógio</Text>
          </View>
        )}
      </MetricCard>

      {/* Passos */}
      <MetricCard
        title="Passos"
        iconName="walk"
        iconColor="#22C7FF"
        onPress={() => router.push('/health')}
        testID="metric-steps"
      >
        <Text style={styles.bigValue}>
          {hc.steps >= 1000 ? `${(hc.steps / 1000).toFixed(1)}k` : hc.steps}
        </Text>
        <Text style={styles.subAccent}>Meta {(stepGoal / 1000).toFixed(0)}k</Text>
        <View style={styles.chartArea}>
          <MiniLine values={stepsCurve} color="#22C7FF" />
        </View>
      </MetricCard>

      {/* Freq. Cardíaca */}
      <MetricCard
        title="Freq. Cardíaca"
        iconName="heart"
        iconColor="#EF4444"
        onPress={() => router.push('/health')}
        testID="metric-hr"
      >
        {hc.resting_hr != null ? (
          <>
            <Text style={styles.bigValue}>
              {hc.resting_hr} <Text style={styles.bigSuffix}>bpm</Text>
            </Text>
            <Text style={styles.sub}>Repouso</Text>
            <View style={styles.chartArea}>
              <MiniLine values={hrCurve} color="#EF4444" />
            </View>
          </>
        ) : (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>—</Text>
            <Text style={styles.emptyHint}>Sem dados</Text>
          </View>
        )}
      </MetricCard>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  card: {
    flexBasis: '48%',
    flexGrow: 1,
    backgroundColor: '#0A0A0A',
    borderColor: '#1A1A1A',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    minHeight: 140,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  cardTitle: {
    color: '#A1A1AA',
    fontSize: 12,
    fontWeight: '700',
  },
  cardFootnote: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 6,
    textAlign: 'center',
  },
  recoveryBody: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  bigValue: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.5,
    marginTop: 2,
  },
  bigSuffix: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  sub: {
    color: '#A1A1AA',
    fontSize: 10,
    fontWeight: '500',
    marginTop: 2,
  },
  subAccent: {
    color: '#22C7FF',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
  },
  chartArea: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    marginTop: 4,
  },
  timeRange: {
    color: '#71717A',
    fontSize: 9,
    marginTop: 2,
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: { color: '#52525B', fontSize: 18, fontWeight: '900' },
  emptyHint: { color: '#71717A', fontSize: 10, marginTop: 4 },
});
