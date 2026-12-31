import { type SeatColor, type SeatColorName, defaultSeatColors } from '@cluestone/domain';

/**
 * Cluestone's colors. The look follows images/home-mockup.png: stone greys
 * with white type, so the dark palette is the main one.
 */
export interface Palette {
  background: string;
  surface: string;
  surfaceRaised: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  /** Cluestone's brand teal (RGB 1, 182, 188): the active toolbar button. Darker in light mode for contrast. */
  tint: string;
}

export const palette: Record<'dark' | 'light', Palette> = {
  dark: {
    background: '#1e1e1f',
    surface: '#2f2f31',
    surfaceRaised: '#4a4a4d',
    border: '#5a5a5e',
    text: '#f5f5f5',
    textMuted: '#b5b5ba',
    accent: '#ffffff',
    tint: '#01b6bc',
  },
  light: {
    background: '#ececee',
    surface: '#ffffff',
    surfaceRaised: '#f6f6f7',
    border: '#d2d2d6',
    text: '#1c1c1e',
    textMuted: '#5f5f66',
    accent: '#1c1c1e',
    tint: '#00868b',
  },
};

/** The fixed seat palette from the tracker rules. */
export const seatColorValues: Record<SeatColorName, string> = {
  red: '#b3362f',
  orange: '#c46a1f',
  yellow: '#b8962a',
  green: '#3f8a4a',
  blue: '#2f6fb3',
  purple: '#7146a6',
};

/** A seat's color as a #rrggbb value: the named colors have their own shades, a custom color is used as picked. */
export function seatColorValue(color: SeatColor): string {
  return color.startsWith('#') ? color : seatColorValues[color as SeatColorName];
}

/** The color a seat gets in a new game, as a value. */
export function defaultSeatColorValue(seat: number): string {
  return seatColorValue(defaultSeatColors[seat] ?? 'red');
}

/** A #rrggbb color with transparency, for see-through surfaces. */
export function withAlpha(hex: string, alpha: number): string {
  const value = parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

/** Two #rrggbb colors mixed, with `amount` of the second (0 to 1). */
export function mixColors(from: string, to: string, amount: number): string {
  const a = parseInt(from.slice(1), 16);
  const b = parseInt(to.slice(1), 16);
  const channel = (shift: number) => Math.round(((a >> shift) & 255) * (1 - amount) + ((b >> shift) & 255) * amount);
  return `#${[16, 8, 0].map((shift) => channel(shift).toString(16).padStart(2, '0')).join('')}`;
}

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const radius = { sm: 8, md: 14, lg: 20, pill: 999 } as const;
export const maxContentWidth = 900;

/** The background of a seat's drawers (commander damage, players): one flat dark grey, the same under every seat color, for white text, grey tiles and the teal buttons. */
export function seatDrawerColor(_seatColor?: string): string {
  return '#2f2f31';
}
