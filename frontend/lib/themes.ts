// Theme palette definitions for VythaLab Pro themes.
// Each theme defines `accent` (primary), `accentSoft` (subtle highlights),
// `bgTint` (very dark tinted background — OLED-friendly), and `borderColor`.

export interface ThemePalette {
  id: string;
  name: string;
  emoji: string;
  accent: string;
  accentSoft: string;
  bgTint: string;       // App background (mostly black with subtle accent cast)
  bgCard: string;       // Card background (slightly lighter than bgTint)
  borderColor: string;  // Border color for cards/elements
  isPro: boolean;
}

export const THEMES: ThemePalette[] = [
  { id: 'classic',  name: 'Clássico',     emoji: '⚪', accent: '#FFFFFF', accentSoft: 'rgba(255,255,255,0.15)', bgTint: '#000000', bgCard: '#0A0A0A', borderColor: '#27272A', isPro: false },
  { id: 'gold',     name: 'Ouro',         emoji: '🟡', accent: '#FFD400', accentSoft: 'rgba(255,212,0,0.15)',   bgTint: '#0A0800', bgCard: '#15110A', borderColor: '#3D3110', isPro: true },
  { id: 'emerald',  name: 'Esmeralda',    emoji: '🟢', accent: '#10B981', accentSoft: 'rgba(16,185,129,0.18)', bgTint: '#03100C', bgCard: '#0A1A14', borderColor: '#0F3D2D', isPro: true },
  { id: 'sapphire', name: 'Safira',       emoji: '🔵', accent: '#3B82F6', accentSoft: 'rgba(59,130,246,0.18)', bgTint: '#040814', bgCard: '#0A1224', borderColor: '#1E3050', isPro: true },
  { id: 'ruby',     name: 'Rubi',         emoji: '🔴', accent: '#EF4444', accentSoft: 'rgba(239,68,68,0.18)',  bgTint: '#100404', bgCard: '#1E0A0A', borderColor: '#3D1414', isPro: true },
  { id: 'amethyst', name: 'Ametista',     emoji: '🟣', accent: '#A855F7', accentSoft: 'rgba(168,85,247,0.20)', bgTint: '#0E0418', bgCard: '#1A0E2E', borderColor: '#3A1A5C', isPro: true },
  { id: 'sunset',   name: 'Pôr do Sol',   emoji: '🟠', accent: '#F97316', accentSoft: 'rgba(249,115,22,0.18)', bgTint: '#100804', bgCard: '#1E1208', borderColor: '#3D2510', isPro: true },
  { id: 'mint',     name: 'Menta',        emoji: '🌿', accent: '#22D3EE', accentSoft: 'rgba(34,211,238,0.18)', bgTint: '#031014', bgCard: '#0A1E24', borderColor: '#0F3848', isPro: true },
];

export const DEFAULT_THEME_ID = 'classic';

export function getTheme(id: string | null | undefined): ThemePalette {
  return THEMES.find((t) => t.id === id) || THEMES[0];
}
