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
  bg: '#000000',
  panel: '#000000',
  card: '#1C1C1E',
  cardAlt: '#2C2C2E',
  line: 'rgba(84, 84, 88, 0.65)',
  lineSoft: 'rgba(84, 84, 88, 0.36)',
  text: '#F2F2F7',
  muted: '#98989D',
  faint: '#636366',
  accent: '#F59E0B',
  accentStrong: '#FBBF24',
  ink: '#F2F2F7',
  inkText: '#000000',
  green: '#30D158',
  greenInk: '#30D158',
  blue: '#0A84FF',
  purple: '#BF5AF2',
  danger: '#FF453A',
  bannerBg: 'rgba(245, 158, 11, 0.14)',
  bannerBorder: 'rgba(245, 158, 11, 0.28)',
  bannerText: '#FBBF24',
  overlay: 'rgba(0, 0, 0, 0.72)'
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
