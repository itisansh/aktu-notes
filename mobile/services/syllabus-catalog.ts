// Canonical AKTU B.Tech CSE 1st-4th year syllabus catalog (generated from src/data/curriculum/*.json).
import {
  GENERATED_EXTRA_STATIC_SUBJECTS,
  GENERATED_SYLLABUS_SUBJECTS,
  type GeneratedSyllabusSubjectEntry
} from './generated-curriculum.ts';

export type SyllabusSubjectEntry = GeneratedSyllabusSubjectEntry;

export const SYLLABUS_SUBJECTS: readonly SyllabusSubjectEntry[] = GENERATED_SYLLABUS_SUBJECTS;

function normalizeCode(value: string): string {
  return value.trim().toUpperCase().replace(/[\s_-]+/g, '');
}

const byKey = new Map<string, SyllabusSubjectEntry>();
const bySemesterAndKey = new Map<string, SyllabusSubjectEntry>();

function indexKey(
  entry: SyllabusSubjectEntry,
  key: string
): void {
  if (!key) return;
  if (!byKey.has(key)) byKey.set(key, entry);
  const semKey = `${entry.semester}:${key}`;
  if (!bySemesterAndKey.has(semKey)) bySemesterAndKey.set(semKey, entry);
}

for (const entry of SYLLABUS_SUBJECTS) {
  indexKey(entry, normalizeCode(entry.code));
  indexKey(entry, entry.name.trim().toLowerCase());
  if (entry.aliases) {
    for (const alias of entry.aliases) {
      const trimmedAlias = alias.trim();
      if (!trimmedAlias) continue;
      indexKey(entry, trimmedAlias.toLowerCase());
      indexKey(entry, normalizeCode(trimmedAlias));
    }
  }
}

/**
 * Finds a canonical AKTU B.Tech CSE subject entry by code, name, or alias across all 4 years in O(1).
 */
export function findSyllabusSubject(
  query: string,
  semester?: number
): SyllabusSubjectEntry | undefined {
  const trimmed = String(query || '').trim();
  if (!trimmed) return undefined;

  const lower = trimmed.toLowerCase();
  const normalized = normalizeCode(trimmed);

  if (typeof semester === 'number' && Number.isInteger(semester)) {
    const semMatch =
      bySemesterAndKey.get(`${semester}:${normalized}`) ||
      bySemesterAndKey.get(`${semester}:${lower}`);
    if (semMatch) return semMatch;
  }

  return byKey.get(normalized) || byKey.get(lower);
}

const CODE_TOKEN = '[A-Z]{2,4}[-\\s_]?\\d{3}[A-Z]?';
const PARENTHESIZED_CODE_RE = new RegExp(`\\((${CODE_TOKEN})\\)`, 'i');
const LEADING_CODE_RE = new RegExp(`^(${CODE_TOKEN})(?:$|[^A-Z0-9])`, 'i');

/**
 * Resolves a canonical subject name from a raw label/code, parenthesized code, or leading code.
 */
export function resolveCanonicalSubjectName(rawLabel: string, semester?: number): string {
  const trimmed = String(rawLabel || '').trim();
  if (!trimmed) return '';

  const direct = findSyllabusSubject(trimmed, semester);
  if (direct) return direct.name;

  const parenthesized = PARENTHESIZED_CODE_RE.exec(trimmed);
  if (parenthesized) {
    const byParens = findSyllabusSubject(parenthesized[1], semester);
    if (byParens) return byParens.name;
  }

  const leadingCode = LEADING_CODE_RE.exec(trimmed);
  if (leadingCode) {
    const byCode = findSyllabusSubject(leadingCode[1], semester);
    if (byCode) return byCode.name;
  }

  return trimmed;
}

const ELECTIVE_CODE_RE = /^(?:(?:BCS|BCAI|BCAM|BCDS|BAI|KCS)0\d+|(?:BOE|KOE)(?:0\d+|[34]\d+[A-Z]?))$/i;
const ALL_ELECTIVE_SUBJECTS: SyllabusSubjectEntry[] = (() => {
  const seen = new Set<string>();
  const out: SyllabusSubjectEntry[] = [];
  for (const entry of [...SYLLABUS_SUBJECTS, ...GENERATED_EXTRA_STATIC_SUBJECTS]) {
    if (!ELECTIVE_CODE_RE.test(entry.code)) continue;
    const key = `${normalizeCode(entry.code)}:${entry.semester}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
  }
  return out;
})();
const ALIAS_REGEX_CACHE = new Map<string, RegExp>();

/**
 * Returns AKTU departmental and open elective subjects, optionally filtered by year/semester.
 */
export function getElectiveSubjects(year?: string, semester?: number | null): SyllabusSubjectEntry[] {
  if (semester && Number.isInteger(semester)) {
    return ALL_ELECTIVE_SUBJECTS.filter((entry) => entry.semester === semester);
  }
  if (year === '2') return ALL_ELECTIVE_SUBJECTS.filter((entry) => entry.semester === 3 || entry.semester === 4);
  if (year === '3') return ALL_ELECTIVE_SUBJECTS.filter((entry) => entry.semester === 5 || entry.semester === 6);
  if (year === '4') return ALL_ELECTIVE_SUBJECTS.filter((entry) => entry.semester === 7 || entry.semester === 8);
  return ALL_ELECTIVE_SUBJECTS;
}

/**
 * Checks whether a material title matches any selected elective code, name, or alias.
 */
export function matchesSelectedElectives(
  title: string,
  electiveCodes: string[],
  semester?: number
): boolean {
  if (!electiveCodes.length) return false;
  const lowerTitle = String(title || '').toLowerCase();
  for (const code of electiveCodes) {
    const normalizedCode = normalizeCode(code);
    const entry =
      findSyllabusSubject(code, semester) ||
      findSyllabusSubject(code) ||
      ALL_ELECTIVE_SUBJECTS.find((e) => e.semester === semester && normalizeCode(e.code) === normalizedCode) ||
      ALL_ELECTIVE_SUBJECTS.find((e) => normalizeCode(e.code) === normalizedCode);
    if (!entry) continue;
    if (lowerTitle.includes(entry.code.toLowerCase())) return true;
    if (lowerTitle.includes(entry.name.toLowerCase())) return true;
    if (entry.aliases?.some((alias) => {
      const clean = alias.trim().toLowerCase();
      if (clean.length < 2) return false;
      let pattern = ALIAS_REGEX_CACHE.get(clean);
      if (!pattern) {
        pattern = new RegExp(`\\b${clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        ALIAS_REGEX_CACHE.set(clean, pattern);
      }
      return pattern.test(lowerTitle);
    })) {
      return true;
    }
  }
  return false;
}
