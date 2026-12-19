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
  bg: '#EAE6DF',
  panel: '#F8F6F1',
  card: '#FFFFFF',
  cardAlt: '#F0ECE5',
  line: 'rgba(41, 32, 22, 0.12)',
  lineSoft: 'rgba(41, 32, 22, 0.07)',
  text: '#24211E',
  muted: '#645F58',
  faint: '#787169',
  accent: '#C44C25',
  accentStrong: '#A53C19',
  ink: '#24211E',
  inkText: '#FFFFFF',
  green: '#247654',
  greenInk: '#166342',
  blue: '#23667B',
  purple: '#68558D',
  danger: '#B91C1C',
  bannerBg: '#FFF0E6',
  bannerBorder: 'rgba(196, 76, 37, 0.24)',
  bannerText: '#913816',
  overlay: 'rgba(41, 32, 22, 0.38)'
};

export const DARK_THEME: ThemePalette = {
  mode: 'dark',
  bg: '#000000',
  panel: '#000000',
  card: '#191919',
  cardAlt: '#272626',
  line: 'rgba(98, 94, 89, 0.65)',
  lineSoft: 'rgba(98, 94, 89, 0.36)',
  text: '#F6F3EE',
  muted: '#B6B1AA',
  faint: '#938D86',
  accent: '#FF885E',
  accentStrong: '#FFA27D',
  ink: '#F6F3EE',
  inkText: '#000000',
  green: '#72D5A1',
  greenInk: '#72D5A1',
  blue: '#77C4DC',
  purple: '#C6ACF4',
  danger: '#FF453A',
  bannerBg: 'rgba(255, 136, 94, 0.14)',
  bannerBorder: 'rgba(255, 136, 94, 0.28)',
  bannerText: '#FFA27D',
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
