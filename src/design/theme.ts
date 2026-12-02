/** Gamenia design tokens — playful, rounded, high-contrast. */

export type ThemeName = 'light' | 'dark';

/** Neutral surface/text tokens per theme. Brand colors below are shared by both themes. */
export const PALETTES = {
  light: {
    bg: '#F6F7FB',
    card: '#FFFFFF',
    /** Raised/secondary surface (chips, inputs, stat boxes). */
    surface: '#EEF1F7',
    ink: '#1D2333',
    inkSoft: '#5B6478',
    muted: '#9AA3B5',
    line: '#E6E9F0',
    gray: '#E5E5E5',
    grayDark: '#C4C4C4',
    scrim: 'rgba(20,24,35,0.55)',
  },
  dark: {
    bg: '#10131C',
    card: '#1C2130',
    surface: '#252B3D',
    ink: '#EEF1F8',
    inkSoft: '#AEB6C8',
    muted: '#717B92',
    line: '#2E3548',
    gray: '#394057',
    grayDark: '#262C3D',
    scrim: 'rgba(0,0,0,0.65)',
  },
} as const;

export type Palette = { [K in keyof (typeof PALETTES)['light']]: string };

let mode: ThemeName = 'light';
/** Called by the save store whenever the persisted theme changes (and on load). */
export function applyThemeMode(next: ThemeName) {
  mode = next;
}
export const currentThemeMode = (): ThemeName => mode;
export const palette = (): Palette => PALETTES[mode];

/**
 * Neutral tokens are getters so any component that reads `colors.ink` during render picks up the
 * active theme. Components that must re-render on a theme switch subscribe via `useThemeMode()`.
 * Never bake neutral tokens into StyleSheet.create or module-level constants.
 */
export const colors = {
  get bg() {
    return PALETTES[mode].bg;
  },
  get card() {
    return PALETTES[mode].card;
  },
  get surface() {
    return PALETTES[mode].surface;
  },
  get ink() {
    return PALETTES[mode].ink;
  },
  get inkSoft() {
    return PALETTES[mode].inkSoft;
  },
  get muted() {
    return PALETTES[mode].muted;
  },
  get line() {
    return PALETTES[mode].line;
  },
  get gray() {
    return PALETTES[mode].gray;
  },
  get grayDark() {
    return PALETTES[mode].grayDark;
  },
  get scrim() {
    return PALETTES[mode].scrim;
  },
  // Brand colors — identical in both themes.
  green: '#58CC02',
  greenDark: '#46A302',
  blue: '#1CB0F6',
  blueDark: '#1593CF',
  yellow: '#FFC800',
  yellowDark: '#E0AC00',
  orange: '#FF9600',
  orangeDark: '#D97F00',
  red: '#FF4B4B',
  redDark: '#D93A3A',
  purple: '#CE82FF',
  purpleDark: '#A866D6',
  pink: '#FF6FAE',
  teal: '#2BD4C3',
} as const;

/** Lighter "lip" color for a chunky button, derived from a base color. */
export const shade: Record<string, string> = {
  [colors.green]: colors.greenDark,
  [colors.blue]: colors.blueDark,
  [colors.yellow]: colors.yellowDark,
  [colors.orange]: colors.orangeDark,
  [colors.red]: colors.redDark,
  [colors.purple]: colors.purpleDark,
};
for (const p of Object.values(PALETTES)) {
  shade[p.gray] = p.grayDark;
  shade[p.card] = p.line;
}

/** Darkens a hex color by `amount` (0..1). Used when no explicit shade is registered. */
export function darken(hex: string, amount = 0.18): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const r = Math.max(0, Math.round(((n >> 16) & 255) * (1 - amount)));
  const g = Math.max(0, Math.round(((n >> 8) & 255) * (1 - amount)));
  const b = Math.max(0, Math.round((n & 255) * (1 - amount)));
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

export function lighten(hex: string, amount = 0.2): string {
  const h = hex.replace('#', '');
  const n = parseInt(h, 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  const r = mix((n >> 16) & 255), g = mix((n >> 8) & 255), b = mix(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

export const lipOf = (c: string) => shade[c] ?? darken(c);

export const radius = { sm: 10, md: 16, lg: 22, xl: 28, pill: 999 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const type = {
  hero: { fontSize: 30, fontWeight: '900' as const, letterSpacing: -0.5 },
  title: { fontSize: 22, fontWeight: '900' as const },
  h2: { fontSize: 18, fontWeight: '800' as const },
  body: { fontSize: 15, fontWeight: '600' as const },
  small: { fontSize: 12, fontWeight: '700' as const },
  micro: { fontSize: 10, fontWeight: '800' as const, letterSpacing: 0.6 },
};
