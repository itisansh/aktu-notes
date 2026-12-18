import {
  GENERATED_EXTRA_STATIC_SUBJECTS,
  GENERATED_SUBJECT_SHORT_NAMES
} from './generated-curriculum.ts';
import { SYLLABUS_SUBJECTS } from './syllabus-catalog.ts';
import type { SyllabusSubjectEntry } from './syllabus-catalog.ts';
import type { Subject } from './types';

export type StaticSubject = Subject & {
  shortName?: string;
  aliases?: readonly string[];
};

type StaticCatalogEntry = SyllabusSubjectEntry & {
  shortName: string;
  branches?: readonly string[];
};

export const STATIC_SUBJECT_SHORT_NAMES: Readonly<Record<string, string>> = GENERATED_SUBJECT_SHORT_NAMES;

const STATIC_CATALOG_ENTRIES: readonly StaticCatalogEntry[] = [
  ...SYLLABUS_SUBJECTS.map((entry): StaticCatalogEntry => ({
    ...entry,
    shortName: entry.shortName || STATIC_SUBJECT_SHORT_NAMES[entry.code] || '',
    branches: entry.branches || ['CSE']
  })),
  ...GENERATED_EXTRA_STATIC_SUBJECTS
];

function mergedAliasesForEntry(entry: StaticCatalogEntry): readonly string[] {
  const base = entry.aliases || [];
  if (!entry.shortName || base.includes(entry.shortName)) return base;
  return [entry.shortName, ...base];
}

const NON_THEORY_CODE_RE = /^[A-Z]{2,4}[1-8]5\d[A-Z]?$/i;
const NON_THEORY_NAME_RE =
  /\b(?:Lab|Workshop|Mini Project|Internship Assessment|Project-I+|General Proficiency|Sports and Yoga|NSS|Startup and Entrepreneurial)\b/i;

export function isNonTheorySubjectEntry(entry: Pick<SyllabusSubjectEntry, 'code' | 'name'>): boolean {
  return NON_THEORY_CODE_RE.test(entry.code.trim()) || NON_THEORY_NAME_RE.test(entry.name);
}

function matchesSemesterFilter(
  entry: SyllabusSubjectEntry,
  semester?: number,
  includeSharedSemesters = false
): boolean {
  if (!semester) return true;
  if (entry.semester === semester) return true;
  if (!includeSharedSemesters) return false;
  return Boolean(entry.sharedSemesters?.includes(semester));
}

export function staticSubjects(
  filters: { q?: string; year?: number; semester?: number; branch?: string; includeSharedSemesters?: boolean } = {}
): StaticSubject[] {
  const words = (filters.q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return STATIC_CATALOG_ENTRIES.filter(entry => {
    const aliases = mergedAliasesForEntry(entry);
    return (
      !isNonTheorySubjectEntry(entry) &&
      (!filters.year || Math.ceil(entry.semester / 2) === filters.year) &&
      matchesSemesterFilter(entry, filters.semester, filters.includeSharedSemesters) &&
      words.every(word => [entry.code, entry.name, entry.shortName, ...aliases].join(' ').toLowerCase().includes(word))
    );
  }).map((entry): StaticSubject => {
    const aliases = mergedAliasesForEntry(entry);
    return {
      _id: `curriculum:${entry.semester}:${entry.code}:${encodeURIComponent(entry.syllabusVersion)}`,
      code: entry.code,
      name: entry.name,
      ...(entry.shortName ? { shortName: entry.shortName } : {}),
      ...(aliases.length ? { aliases } : {}),
      semester: entry.semester,
      syllabusVersion: entry.syllabusVersion,
      branches: [...(entry.branches || ['CSE'])]
    };
  }).filter(entry => !filters.branch || filters.branch === 'ALL' || entry.branches.includes(filters.branch));
}

/**
 * Appends any CSE syllabus subjects missing from a complete live API page at the bottom with 0 files.
 */
export function appendZeroCountSubjects(
  remoteItems: Subject[],
  filters: { year?: number; semester?: number; branch?: string; includeSharedSemesters?: boolean } = {}
): Subject[] {
  if (filters.branch && filters.branch !== 'CSE') return remoteItems;
  const present = new Set(remoteItems.map((item) => `${item.code.toUpperCase()}:${item.semester}`));
  const missing = staticSubjects(filters)
    .filter((item) => !present.has(`${item.code.toUpperCase()}:${item.semester}`))
    .map((item) => ({ ...item, materialCount: 0 }));
  return missing.length > 0 ? [...remoteItems, ...missing] : remoteItems;
}

/**
 * Formats the availability count label shown on subject cards and subject search hits.
 */
export function formatSubjectCountLabel(count: number, isPyq = false): string {
  if (isPyq) return `${count} ${count === 1 ? 'PYQ' : 'PYQs'}`;
  return `${count} ${count === 1 ? 'file' : 'files'}`;
}
