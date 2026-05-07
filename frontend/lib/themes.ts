// Theme palette definitions for FitKeep Pro themes.
// Each theme defines an `accent` (primary action) and `accentSoft` (subtle highlights).
// The base background remains black (#000) for OLED-friendly UX across all themes.

export interface ThemePalette {
  id: string;
  name: string;
  emoji: string;
  accent: string;       // Primary buttons, FAB, progress bars
  accentSoft: string;   // Soft glow / borders
  isPro: boolean;
}

export const THEMES: ThemePalette[] = [
  { id: 'classic',  name: 'Clássico',     emoji: '⚪', accent: '#FFFFFF', accentSoft: 'rgba(255,255,255,0.15)', isPro: false },
  { id: 'gold',     name: 'Ouro',         emoji: '🟡', accent: '#FFD400', accentSoft: 'rgba(255,212,0,0.15)',   isPro: true },
  { id: 'emerald',  name: 'Esmeralda',    emoji: '🟢', accent: '#10B981', accentSoft: 'rgba(16,185,129,0.18)', isPro: true },
  { id: 'sapphire', name: 'Safira',       emoji: '🔵', accent: '#3B82F6', accentSoft: 'rgba(59,130,246,0.18)', isPro: true },
  { id: 'ruby',     name: 'Rubi',         emoji: '🔴', accent: '#EF4444', accentSoft: 'rgba(239,68,68,0.18)',  isPro: true },
  { id: 'amethyst', name: 'Ametista',     emoji: '🟣', accent: '#A855F7', accentSoft: 'rgba(168,85,247,0.20)', isPro: true },
  { id: 'sunset',   name: 'Pôr do Sol',   emoji: '🟠', accent: '#F97316', accentSoft: 'rgba(249,115,22,0.18)', isPro: true },
  { id: 'mint',     name: 'Menta',        emoji: '🌿', accent: '#22D3EE', accentSoft: 'rgba(34,211,238,0.18)', isPro: true },
];

export const DEFAULT_THEME_ID = 'classic';

export function getTheme(id: string | null | undefined): ThemePalette {
  return THEMES.find((t) => t.id === id) || THEMES[0];
}
