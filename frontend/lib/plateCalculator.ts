// Greedy plate calculator. 100% local, no API.

export interface Plate {
  weight: number;
  count: number;
  color: string;
  textColor: string;
}

export interface PlateBar {
  id: string;
  label: string;
  weight: number;
}

export interface PlateResult {
  perSide: number;
  plates: Plate[]; // ordered largest to smallest, count >= 1
  remainder: number; // kg that could not be matched
  valid: boolean;   // remainder < 0.01
  closestAchievable?: number; // total weight actually achievable if invalid
}

// IPF color spec (kg)
export const PLATE_COLORS: Record<number, { bg: string; text: string }> = {
  25:   { bg: '#EF4444', text: '#FFFFFF' }, // red
  20:   { bg: '#3B82F6', text: '#FFFFFF' }, // blue
  15:   { bg: '#FACC15', text: '#000000' }, // yellow
  10:   { bg: '#22C55E', text: '#FFFFFF' }, // green
  5:    { bg: '#FAFAFA', text: '#000000' }, // white
  2.5:  { bg: '#27272A', text: '#FFFFFF' }, // black
  1.25: { bg: '#A1A1AA', text: '#000000' }, // chrome
};

export const DEFAULT_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25];

export const BARS: PlateBar[] = [
  { id: 'olympic',   label: 'Olímpica (20kg)',   weight: 20 },
  { id: 'female',    label: 'Feminina (15kg)',   weight: 15 },
  { id: 'short',     label: 'Curta (10kg)',      weight: 10 },
  { id: 'ezbar',     label: 'EZ / W (7kg)',      weight: 7  },
  { id: 'none',      label: 'Sem barra (halter)',weight: 0  },
];

export function calculatePlates(
  totalWeight: number,
  barWeight: number,
  available: number[] = DEFAULT_PLATES_KG,
): PlateResult {
  const perSide = (totalWeight - barWeight) / 2;
  if (perSide < 0) {
    return { perSide: 0, plates: [], remainder: 0, valid: false };
  }
  if (perSide === 0) {
    return { perSide: 0, plates: [], remainder: 0, valid: true };
  }
  const sorted = [...available].sort((a, b) => b - a);
  let remaining = perSide;
  const plates: Plate[] = [];
  for (const p of sorted) {
    const count = Math.floor((remaining + 1e-9) / p);
    if (count > 0) {
      const c = PLATE_COLORS[p] || { bg: '#FFFFFF', text: '#000000' };
      plates.push({ weight: p, count, color: c.bg, textColor: c.text });
      remaining -= p * count;
    }
  }
  const remainder = Math.round(remaining * 100) / 100;
  const valid = remainder < 0.01;
  let closestAchievable: number | undefined;
  if (!valid) {
    const achievedPerSide = perSide - remainder;
    closestAchievable = Math.round((barWeight + 2 * achievedPerSide) * 100) / 100;
  }
  return { perSide, plates, remainder, valid, closestAchievable };
}

export function plateListString(plates: Plate[]): string {
  if (!plates.length) return '—';
  return plates.map((p) => `${p.count}×${p.weight}`).join(' + ');
}
