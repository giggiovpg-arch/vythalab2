/**
 * VythaLab — DualAxisChart
 * Combines multiple metric series in a single chart with up to 2 Y-axes
 * (left + right scales), useful for showing related-but-different-unit
 * metrics like Distance/Pace or Weight/BodyFat/MuscleMass.
 */
import React from 'react';
import { View, Text, StyleSheet, Dimensions } from 'react-native';
import Svg, {
  Polyline,
  Circle,
  Line,
  Text as SvgText,
  Rect,
  Defs,
  LinearGradient,
  Stop,
} from 'react-native-svg';

export interface Series {
  /** Display name */
  label: string;
  /** Color hex */
  color: string;
  /** Unit (e.g., "kg", "%", "min/km") */
  unit: string;
  /** Use right Y-axis? (false = left) */
  rightAxis?: boolean;
  /** Render style */
  type?: 'line' | 'bar';
  /** Data points aligned with the shared dates array */
  values: number[];
}

interface Props {
  /** ISO date strings, shared X axis */
  dates: string[];
  series: Series[];
  /** Card title */
  title: string;
}

const SCREEN_W = Dimensions.get('window').width;
const CHART_W = SCREEN_W - 60;
const CHART_H = 200;
const PAD_LEFT = 38;
const PAD_RIGHT = 38;
const PAD_TOP = 18;
const PAD_BOTTOM = 28;
const PLOT_W = CHART_W - PAD_LEFT - PAD_RIGHT;
const PLOT_H = CHART_H - PAD_TOP - PAD_BOTTOM;

function fmt(v: number) {
  if (!isFinite(v)) return '—';
  if (Math.abs(v) >= 1000) return (v / 1000).toFixed(1) + 'k';
  if (Math.abs(v) < 10) return v.toFixed(1);
  return Math.round(v).toString();
}

function nicePad(min: number, max: number) {
  if (max === min) {
    return { min: Math.max(0, min - 1), max: max + 1 };
  }
  const range = max - min;
  return {
    min: Math.max(0, min - range * 0.15),
    max: max + range * 0.15,
  };
}

export default function DualAxisChart({ dates, series, title }: Props) {
  const leftSeries = series.filter((s) => !s.rightAxis);
  const rightSeries = series.filter((s) => s.rightAxis);

  // Compute Y domains
  const leftVals = leftSeries.flatMap((s) => s.values.filter((v) => Number.isFinite(v)));
  const rightVals = rightSeries.flatMap((s) => s.values.filter((v) => Number.isFinite(v)));
  const left = leftVals.length
    ? nicePad(Math.min(...leftVals), Math.max(...leftVals))
    : { min: 0, max: 100 };
  const right = rightVals.length
    ? nicePad(Math.min(...rightVals), Math.max(...rightVals))
    : { min: 0, max: 100 };

  const xFor = (i: number) => {
    if (dates.length <= 1) return PAD_LEFT + PLOT_W / 2;
    return PAD_LEFT + (i / (dates.length - 1)) * PLOT_W;
  };
  const yForLeft = (v: number) =>
    PAD_TOP + PLOT_H - ((v - left.min) / (left.max - left.min || 1)) * PLOT_H;
  const yForRight = (v: number) =>
    PAD_TOP + PLOT_H - ((v - right.min) / (right.max - right.min || 1)) * PLOT_H;

  // Bar width when bars are used
  const barW = Math.max(4, Math.min(20, (PLOT_W / Math.max(1, dates.length)) * 0.35));

  const hasData = dates.length > 0 && (leftVals.length > 0 || rightVals.length > 0);

  return (
    <View style={s.card}>
      {/* Header */}
      <Text style={s.title}>{title}</Text>
      <View style={s.legend}>
        {series.map((sr) => (
          <View key={sr.label} style={s.legendItem}>
            <View
              style={[
                s.legendDot,
                {
                  backgroundColor: sr.color,
                  borderRadius: sr.type === 'bar' ? 2 : 5,
                },
              ]}
            />
            <Text style={s.legendText}>
              {sr.label}
              {sr.rightAxis ? '  (D)' : ''}
            </Text>
          </View>
        ))}
      </View>

      {!hasData ? (
        <View style={s.empty}>
          <Text style={s.emptyText}>Sem dados ainda</Text>
        </View>
      ) : (
        <Svg width={CHART_W} height={CHART_H}>
          <Defs>
            {leftSeries
              .filter((sr) => sr.type !== 'bar')
              .map((sr) => (
                <LinearGradient
                  key={`gL_${sr.label}`}
                  id={`gL_${sr.label.replace(/\W/g, '')}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <Stop offset="0" stopColor={sr.color} stopOpacity="0.35" />
                  <Stop offset="1" stopColor={sr.color} stopOpacity="0" />
                </LinearGradient>
              ))}
          </Defs>

          {/* Grid */}
          <Line
            x1={PAD_LEFT}
            x2={CHART_W - PAD_RIGHT}
            y1={PAD_TOP}
            y2={PAD_TOP}
            stroke="#1F1F22"
            strokeWidth={1}
          />
          <Line
            x1={PAD_LEFT}
            x2={CHART_W - PAD_RIGHT}
            y1={PAD_TOP + PLOT_H / 2}
            y2={PAD_TOP + PLOT_H / 2}
            stroke="#1F1F22"
            strokeWidth={1}
            strokeDasharray="3,3"
          />
          <Line
            x1={PAD_LEFT}
            x2={CHART_W - PAD_RIGHT}
            y1={PAD_TOP + PLOT_H}
            y2={PAD_TOP + PLOT_H}
            stroke="#1F1F22"
            strokeWidth={1}
          />

          {/* Left Y axis labels */}
          {leftSeries.length > 0 && (
            <>
              <SvgText
                x={PAD_LEFT - 6}
                y={PAD_TOP + 4}
                fill={leftSeries[0].color}
                fontSize="9"
                fontWeight="700"
                textAnchor="end"
              >
                {fmt(left.max)}
              </SvgText>
              <SvgText
                x={PAD_LEFT - 6}
                y={PAD_TOP + PLOT_H + 3}
                fill={leftSeries[0].color}
                fontSize="9"
                fontWeight="700"
                textAnchor="end"
              >
                {fmt(left.min)}
              </SvgText>
            </>
          )}

          {/* Right Y axis labels */}
          {rightSeries.length > 0 && (
            <>
              <SvgText
                x={CHART_W - PAD_RIGHT + 4}
                y={PAD_TOP + 4}
                fill={rightSeries[0].color}
                fontSize="9"
                fontWeight="700"
                textAnchor="start"
              >
                {fmt(right.max)}
              </SvgText>
              <SvgText
                x={CHART_W - PAD_RIGHT + 4}
                y={PAD_TOP + PLOT_H + 3}
                fill={rightSeries[0].color}
                fontSize="9"
                fontWeight="700"
                textAnchor="start"
              >
                {fmt(right.min)}
              </SvgText>
            </>
          )}

          {/* Render bars first (under lines) */}
          {series
            .filter((sr) => sr.type === 'bar')
            .map((sr, sIdx) => {
              const otherBars = series.filter((s2) => s2.type === 'bar').length;
              const slot = series.filter((s2) => s2.type === 'bar').indexOf(sr);
              const offset = (slot - (otherBars - 1) / 2) * (barW + 2);
              return sr.values.map((v, i) => {
                if (!Number.isFinite(v) || v <= 0) return null;
                const yFn = sr.rightAxis ? yForRight : yForLeft;
                const y = yFn(v);
                const x = xFor(i) + offset - barW / 2;
                return (
                  <Rect
                    key={`bar_${sr.label}_${i}`}
                    x={x}
                    y={y}
                    width={barW}
                    height={PAD_TOP + PLOT_H - y}
                    fill={sr.color}
                    opacity={0.85}
                    rx={2}
                  />
                );
              });
            })}

          {/* Lines + area for line series */}
          {leftSeries
            .filter((sr) => sr.type !== 'bar')
            .map((sr) => {
              const pts = sr.values
                .map((v, i) => (Number.isFinite(v) ? `${xFor(i)},${yForLeft(v)}` : null))
                .filter(Boolean)
                .join(' ');
              return (
                <React.Fragment key={`lL_${sr.label}`}>
                  <Polyline
                    points={pts}
                    fill="none"
                    stroke={sr.color}
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  {sr.values.map((v, i) =>
                    Number.isFinite(v) ? (
                      <Circle
                        key={`pL_${sr.label}_${i}`}
                        cx={xFor(i)}
                        cy={yForLeft(v)}
                        r={2.5}
                        fill="#000"
                        stroke={sr.color}
                        strokeWidth={1.5}
                      />
                    ) : null,
                  )}
                </React.Fragment>
              );
            })}

          {rightSeries
            .filter((sr) => sr.type !== 'bar')
            .map((sr) => {
              const pts = sr.values
                .map((v, i) => (Number.isFinite(v) ? `${xFor(i)},${yForRight(v)}` : null))
                .filter(Boolean)
                .join(' ');
              return (
                <React.Fragment key={`lR_${sr.label}`}>
                  <Polyline
                    points={pts}
                    fill="none"
                    stroke={sr.color}
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    strokeDasharray="4,3"
                  />
                  {sr.values.map((v, i) =>
                    Number.isFinite(v) ? (
                      <Circle
                        key={`pR_${sr.label}_${i}`}
                        cx={xFor(i)}
                        cy={yForRight(v)}
                        r={2.5}
                        fill="#000"
                        stroke={sr.color}
                        strokeWidth={1.5}
                      />
                    ) : null,
                  )}
                </React.Fragment>
              );
            })}
        </Svg>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: '#0A0A0A',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#1F1F22',
    padding: 16,
    marginBottom: 14,
  },
  title: { color: '#FFF', fontSize: 16, fontWeight: '900', letterSpacing: -0.3 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 6, marginBottom: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10 },
  legendText: { color: '#A1A1AA', fontSize: 11, fontWeight: '700' },
  empty: { height: CHART_H, alignItems: 'center', justifyContent: 'center' },
  emptyText: { color: '#52525B', fontSize: 13 },
});
