export type ThemeMode = 'light' | 'dark';
export type AcademicYear = '1' | '2' | '3' | '4';

export interface ThemePalette {
  mode: ThemeMode;
  bg: string;
  panel: string;
  card: string;
  cardAlt: string;
  line: string;
  lineSoft: string;
  text: string;
  muted: string;
  faint: string;
  accent: string;
  accentStrong: string;
  ink: string;
  inkText: string;
  green: string;
  greenInk: string;
  blue: string;
  purple: string;
  danger: string;
  bannerBg: string;
  bannerBorder: string;
  bannerText: string;
  overlay: string;
}

export const LIGHT_THEME: ThemePalette = {
  mode: 'light',
  bg: '#E8EBEF',
  panel: '#F4F5F7',
  card: '#FFFFFF',
  cardAlt: '#EDEFF1',
  line: 'rgba(15, 17, 21, 0.12)',
  lineSoft: 'rgba(15, 17, 21, 0.07)',
  text: '#0F1115',
  muted: '#5B6470',
  faint: '#8A919E',
  accent: '#D97706',
  accentStrong: '#B45309',
  ink: '#0F1115',
  inkText: '#FFFFFF',
  green: '#16A34A',
  greenInk: '#15803D',
  blue: '#0284C7',
  purple: '#7C3AED',
  danger: '#B91C1C',
  bannerBg: '#FFF7ED',
  bannerBorder: 'rgba(217, 119, 6, 0.32)',
  bannerText: '#9A4A08',
  overlay: 'rgba(15, 17, 21, 0.38)'
};

export const DARK_THEME: ThemePalette = {
  mode: 'dark',
  bg: '#0B0B0D',
  panel: '#0B0B0D',
  card: '#1B1C20',
  cardAlt: '#26272C',
  line: 'rgba(255, 255, 255, 0.14)',
  lineSoft: 'rgba(255, 255, 255, 0.08)',
  text: '#F4F5F7',
  muted: '#A1A6B0',
  faint: '#6F7580',
  accent: '#F59E0B',
  accentStrong: '#FBBF24',
  ink: '#34363D',
  inkText: '#FFFFFF',
  green: '#16A34A',
  greenInk: '#4ADE80',
  blue: '#38BDF8',
  purple: '#A78BFA',
  danger: '#F87171',
  bannerBg: 'rgba(245, 158, 11, 0.14)',
  bannerBorder: 'rgba(245, 158, 11, 0.35)',
  bannerText: '#FBBF24',
  overlay: 'rgba(0, 0, 0, 0.62)'
};

export function getTheme(mode: ThemeMode): ThemePalette {
  return mode === 'dark' ? DARK_THEME : LIGHT_THEME;
}

export const YEAR_LABELS: Record<AcademicYear, string> = {
  '1': '1st Year',
  '2': '2nd Year',
  '3': '3rd Year',
  '4': '4th Year'
};

export const YEAR_SEMESTER_RANGE: Record<AcademicYear, string> = {
  '1': 'Sem 1–2',
  '2': 'Sem 3–4',
  '3': 'Sem 5–6',
  '4': 'Sem 7–8'
};

export function yearSemesters(year: AcademicYear): [number, number] {
  const first = (Number(year) - 1) * 2 + 1;
  return [first, first + 1];
}
