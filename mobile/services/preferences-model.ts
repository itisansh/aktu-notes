import { yearSemesters } from './theme.ts';
import type { AcademicYear, ThemeMode } from './theme.ts';

export type PreferredMaterialType = 'all' | 'notes' | 'handwritten' | 'pyq' | 'syllabus';

export const BRANCH_OPTIONS = [
  { value: 'ALL', label: 'All B.Tech branches' },
  { value: 'CSE', label: 'CSE (Computer Science)' },
  { value: 'IT', label: 'IT (Information Technology)' },
  { value: 'CS', label: 'CS (Computer Science & Engg)' },
  { value: 'AI/ML', label: 'CSE (AI & ML)' },
  { value: 'ECE', label: 'ECE (Electronics & Comm.)' },
  { value: 'EE', label: 'EE (Electrical)' },
  { value: 'ME', label: 'ME (Mechanical)' },
  { value: 'CE', label: 'CE (Civil)' }
] as const;

export interface UserPreferences {
  displayName: string;
  rollNumber: string;
  year: AcademicYear | '';
  semester: number | null;
  branch: string;
  preferredSource: string;
  preferredType: PreferredMaterialType;
  theme: ThemeMode;
  creatorToastCount: number;
}

export const MAX_CREATOR_TOAST_DISPLAYS = 2;

export const DEFAULT_PREFERENCES: UserPreferences = {
  displayName: '',
  rollNumber: '',
  year: '3',
  semester: null,
  branch: 'CSE',
  preferredSource: '',
  preferredType: 'all',
  theme: 'light',
  creatorToastCount: 0
};

export function shouldShowCreatorToast(count: number, max = MAX_CREATOR_TOAST_DISPLAYS): boolean {
  return Number.isInteger(count) ? count < max : count === 0;
}

const VALID_TYPES = new Set<PreferredMaterialType>(['all', 'notes', 'handwritten', 'pyq', 'syllabus']);

/**
 * Validates and normalizes persisted preference rows into UserPreferences.
 */
export function parsePreferencesMap(map: Map<string, string>): UserPreferences {
  const rawYear = map.get('year');
  const year: AcademicYear | '' =
    rawYear === '' || rawYear === '1' || rawYear === '2' || rawYear === '3' || rawYear === '4'
      ? rawYear
      : '3';

  const rawSem = Number(map.get('semester'));
  let semester: number | null =
    Number.isInteger(rawSem) && rawSem >= 1 && rawSem <= 8 ? rawSem : null;
  if (year && semester !== null && !yearSemesters(year).includes(semester)) {
    semester = null;
  }

  const rawBranch = (map.get('branch') || 'CSE').trim().toUpperCase();
  const branch = rawBranch || 'CSE';
  const preferredSource = (map.get('preferredSource') || '').trim();
  const rawType = map.get('preferredType') as PreferredMaterialType | undefined;
  const preferredType: PreferredMaterialType = rawType && VALID_TYPES.has(rawType) ? rawType : 'all';
  const theme = map.get('theme') === 'dark' ? 'dark' : 'light';
  const rawToastCount = Number(map.get('creatorToastCount'));
  const creatorToastCount =
    Number.isInteger(rawToastCount) && rawToastCount >= 0 ? Math.min(99, rawToastCount) : 0;

  return {
    displayName: map.get('displayName') ?? '',
    rollNumber: map.get('rollNumber') ?? '',
    year,
    semester,
    branch,
    preferredSource,
    preferredType,
    theme,
    creatorToastCount
  };
}

/**
 * Builds the /api/materials query used to surface notes relevant to the user's saved profile.
 */
export function relevantMaterialQuery(prefs: UserPreferences) {
  return {
    year: prefs.year ? Number(prefs.year) : undefined,
    semester: prefs.semester ?? undefined,
    branch: prefs.branch && prefs.branch !== 'ALL' ? prefs.branch : undefined,
    source: prefs.preferredSource || undefined,
    type: prefs.preferredType !== 'all' ? prefs.preferredType : undefined,
    limit: 6
  };
}
