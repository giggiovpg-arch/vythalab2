import { View, Text, StyleSheet } from 'react-native';
import Svg, { Rect, Line } from 'react-native-svg';
import { Plate } from '../lib/plateCalculator';

interface Props {
  plates: Plate[];   // largest to smallest
  barLabel?: string;
  height?: number;
}

/**
 * Visual representation of a barbell loaded with plates.
 * Renders the bar in the middle, with plates stacked symmetrically on both sides.
 * Plate dimensions scale proportionally to weight for visual realism.
 */
export default function PlateBarView({ plates, barLabel, height = 180 }: Props) {
  // Plate visual scaling: 25kg = 100%, 1.25kg = 28%
  const sizeFor = (w: number): { h: number; thick: number } => {
    const ratio = Math.max(0.28, Math.min(1, w / 25));
    return {
      h: Math.round(height * ratio),
      thick: Math.round(8 + ratio * 16), // 11..24
    };
  };

  // Flatten plates: each plate count expanded into individual items
  const items: { weight: number; color: string; textColor: string }[] = [];
  for (const p of plates) {
    for (let i = 0; i < p.count; i++) {
      items.push({ weight: p.weight, color: p.color, textColor: p.textColor });
    }
  }

  const totalSideWidth = items.reduce((sum, p) => sum + sizeFor(p.weight).thick + 2, 0);
  const barCenterWidth = 90;
  const barEndWidth = 14; // sleeve cap
  const totalWidth = totalSideWidth * 2 + barCenterWidth + barEndWidth * 2 + 40;
  const cy = height / 2;
  const barH = 12;

  return (
    <View style={styles.wrapper}>
      <Svg width={totalWidth} height={height} viewBox={`0 0 ${totalWidth} ${height}`}>
        {/* Bar shaft (center) */}
        <Rect
          x={20 + totalSideWidth + barEndWidth}
          y={cy - barH / 2}
          width={barCenterWidth}
          height={barH}
          rx={3}
          fill="#9CA3AF"
        />
        {/* Sleeves (where plates slide on) */}
        <Rect
          x={20}
          y={cy - barH / 2 - 2}
          width={totalSideWidth + barEndWidth}
          height={barH + 4}
          rx={2}
          fill="#6B7280"
        />
        <Rect
          x={20 + totalSideWidth + barEndWidth + barCenterWidth}
          y={cy - barH / 2 - 2}
          width={totalSideWidth + barEndWidth}
          height={barH + 4}
          rx={2}
          fill="#6B7280"
        />
        {/* Sleeve caps */}
        <Rect x={20} y={cy - 18} width={5} height={36} rx={2} fill="#374151" />
        <Rect x={totalWidth - 25} y={cy - 18} width={5} height={36} rx={2} fill="#374151" />

        {/* Right side plates (largest first, closest to bar) */}
        {(() => {
          let xPos = 20 + totalSideWidth + barEndWidth + barCenterWidth + 4;
          return items.map((p, i) => {
            const { h, thick } = sizeFor(p.weight);
            const rect = (
              <Rect
                key={`r-${i}`}
                x={xPos}
                y={cy - h / 2}
                width={thick}
                height={h}
                rx={3}
                fill={p.color}
                stroke="#000"
                strokeWidth={0.5}
              />
            );
            xPos += thick + 2;
            return rect;
          });
        })()}

        {/* Left side plates (mirror) */}
        {(() => {
          let xPos = 20 + totalSideWidth + barEndWidth - 4;
          return items.map((p, i) => {
            const { h, thick } = sizeFor(p.weight);
            xPos -= thick + 2;
            return (
              <Rect
                key={`l-${i}`}
                x={xPos}
                y={cy - h / 2}
                width={thick}
                height={h}
                rx={3}
                fill={p.color}
                stroke="#000"
                strokeWidth={0.5}
              />
            );
          });
        })()}

        {/* Center collar lines */}
        <Line
          x1={20 + totalSideWidth + barEndWidth + barCenterWidth / 2 - 6}
          y1={cy - 10}
          x2={20 + totalSideWidth + barEndWidth + barCenterWidth / 2 - 6}
          y2={cy + 10}
          stroke="#1F2937"
          strokeWidth={1}
        />
      </Svg>
      {barLabel ? <Text style={styles.barLabel}>{barLabel}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  barLabel: {
    color: '#71717A',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 6,
    letterSpacing: 0.5,
  },
});
