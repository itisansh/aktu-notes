import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, '..');
const DEFAULT_CURRICULUM_DIR = join(REPO_ROOT, 'src', 'data', 'curriculum');
const DEFAULT_OUTPUT_PATH = join(REPO_ROOT, 'mobile', 'services', 'generated-curriculum.ts');

function normalizeBranches(rawBranches, fallback = ['CSE']) {
  const list = Array.isArray(rawBranches) && rawBranches.length > 0 ? rawBranches : fallback;
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const normalized = item.trim().toUpperCase();
    if (!normalized || !/^[A-Z0-9 &-]{1,40}$/.test(normalized) || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
  }
  return out.length > 0 ? out.slice(0, 20) : ['CSE'];
}

function expandBranchGroup(entry, branchGroups = {}) {
  const groupName = typeof entry?.branchGroup === 'string' ? entry.branchGroup.trim().toUpperCase() : '';
  const groupBranches = groupName && Array.isArray(branchGroups[groupName]) ? branchGroups[groupName] : [];
  const rawBranches = Array.isArray(entry?.branches) ? entry.branches : [];
  if (!groupBranches.length && !rawBranches.length) return undefined;
  return normalizeBranches([...rawBranches, ...groupBranches]);
}

function normalizeUnitMap(units) {
  if (!units) return undefined;
  const raw = Array.isArray(units)
    ? Object.fromEntries(units.map((u) => [String(u.unit), String(u.title)]))
    : units;
  const keys = Object.keys(raw).sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
  if (keys.length === 0) return undefined;
  const ordered = {};
  for (const key of keys) {
    ordered[key] = raw[key];
  }
  return ordered;
}

function dedupeStrings(items) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const trimmed = String(item || '').trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function loadCanonicalCurriculum(curriculumDir = DEFAULT_CURRICULUM_DIR) {
  const extraPath = join(curriculumDir, 'extra-subjects.json');
  const extraData = existsSync(extraPath)
    ? JSON.parse(readFileSync(extraPath, 'utf8'))
    : { branchGroups: {}, legacyAliases: {}, subjects: [] };
  const branchGroups = extraData.branchGroups && typeof extraData.branchGroups === 'object'
    ? extraData.branchGroups
    : {};
  const legacyAliases = extraData.legacyAliases && typeof extraData.legacyAliases === 'object'
    ? extraData.legacyAliases
    : {};

  const syllabusFiles = readdirSync(curriculumDir)
    .filter((name) => /^syllabus-.*\.json$/i.test(name))
    .sort();

  const syllabusByCode = new Map();
  for (const file of syllabusFiles) {
    const syllabus = JSON.parse(readFileSync(join(curriculumDir, file), 'utf8'));
    if (!syllabus?.semesters) continue;
    const semesterKeys = Object.keys(syllabus.semesters).sort((a, b) => Number(a) - Number(b));
    for (const semKey of semesterKeys) {
      const semester = Number(semKey);
      const semData = syllabus.semesters[semKey];
      for (const item of semData?.subjects || []) {
        if (!item?.code || !item?.name) continue;
        const code = String(item.code).trim().toUpperCase();
        const units = normalizeUnitMap(item.units);
        const aliases = Array.isArray(item.aliases) ? dedupeStrings(item.aliases) : [];
        const branches = expandBranchGroup(item, branchGroups) || normalizeBranches(syllabus.branches, ['CSE']);
        const shortName = item.shortName ? String(item.shortName).trim().toUpperCase() : undefined;
        syllabusByCode.set(code, {
          code,
          name: String(item.name).trim(),
          semester,
          syllabusVersion: String(syllabus.syllabusVersion || '2024-25').trim(),
          ...(shortName ? { shortName } : {}),
          branches,
          ...(aliases.length ? { aliases } : {}),
          ...(units ? { units } : {})
        });
      }
    }
  }

  const overridesPath = join(curriculumDir, 'subjects.json');
  if (existsSync(overridesPath)) {
    const overrides = JSON.parse(readFileSync(overridesPath, 'utf8'));
    for (const [key, override] of Object.entries(overrides)) {
      if (!override || typeof override !== 'object') continue;
      const code = String(override.code || key).trim().toUpperCase();
      const prev = syllabusByCode.get(code) || syllabusByCode.get(key.toUpperCase()) || {};
      if (key.toUpperCase() !== code && syllabusByCode.has(key.toUpperCase())) {
        syllabusByCode.delete(key.toUpperCase());
      }
      const units = normalizeUnitMap(override.units) || prev.units;
      const aliases = Array.isArray(override.aliases)
        ? dedupeStrings(override.aliases)
        : prev.aliases || [];
      const branches = expandBranchGroup(override, branchGroups) || prev.branches || ['CSE'];
      const shortName = override.shortName
        ? String(override.shortName).trim().toUpperCase()
        : prev.shortName;
      syllabusByCode.set(code, {
        code,
        name: String(override.name || prev.name || '').trim(),
        semester: Number(override.semester ?? prev.semester),
        syllabusVersion: String(override.syllabusVersion || prev.syllabusVersion || '2024-25').trim(),
        ...(shortName ? { shortName } : {}),
        branches,
        ...(aliases.length ? { aliases } : {}),
        ...(units ? { units } : {})
      });
    }
  }

  const syllabusSubjects = Array.from(syllabusByCode.values());

  const extraStaticSubjects = (Array.isArray(extraData.subjects) ? extraData.subjects : [])
    .filter((item) => item && typeof item === 'object' && item.code && item.name && !item.discontinued)
    .map((item) => {
      const code = String(item.code).trim().toUpperCase();
      const shortName = String(item.shortName || '').trim().toUpperCase();
      const branches = expandBranchGroup(item, branchGroups) || ['CSE'];
      const aliases = dedupeStrings([
        ...(Array.isArray(item.aliases) ? item.aliases : []),
        ...(Array.isArray(legacyAliases[code]) ? legacyAliases[code] : [])
      ]);
      return {
        code,
        name: String(item.name).trim(),
        shortName,
        semester: Number(item.semester),
        syllabusVersion: String(item.syllabusVersion || '2024-25').trim(),
        branches,
        ...(aliases.length ? { aliases } : {})
      };
    });

  const shortNames = {};
  for (const entry of syllabusSubjects) {
    if (entry.shortName) shortNames[entry.code] = entry.shortName;
  }
  for (const entry of extraStaticSubjects) {
    if (entry.shortName) shortNames[entry.code] = entry.shortName;
  }

  const orderedShortNames = {};
  const semOrder = new Map();
  for (const entry of [...syllabusSubjects, ...extraStaticSubjects]) {
    if (!semOrder.has(entry.code)) semOrder.set(entry.code, entry.semester);
  }
  for (const code of Object.keys(shortNames).sort((a, b) => {
    const semDiff = (semOrder.get(a) || 99) - (semOrder.get(b) || 99);
    return semDiff !== 0 ? semDiff : a.localeCompare(b);
  })) {
    orderedShortNames[code] = shortNames[code];
  }

  return {
    syllabusSubjects,
    extraStaticSubjects,
    shortNames: orderedShortNames
  };
}

function formatTsValue(value, indent = 0) {
  const pad = ' '.repeat(indent);
  const childPad = ' '.repeat(indent + 2);
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const isSimple = value.every((v) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean');
    if (isSimple) {
      const inline = `[${value.map((v) => formatTsValue(v, 0)).join(', ')}]`;
      if (inline.length + indent <= 100) return inline;
    }
    return `[\n${value.map((v) => `${childPad}${formatTsValue(v, indent + 2)}`).join(',\n')}\n${pad}]`;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined);
    if (entries.length === 0) return '{}';
    return `{\n${entries.map(([k, v]) => {
      const key = /^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? k : `'${k.replace(/'/g, "\\'")}'`;
      return `${childPad}${key}: ${formatTsValue(v, indent + 2)}`;
    }).join(',\n')}\n${pad}}`;
  }
  if (typeof value === 'string') {
    return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  }
  return String(value);
}

export function renderGeneratedCurriculumTs(curriculumDir = DEFAULT_CURRICULUM_DIR) {
  const { syllabusSubjects, extraStaticSubjects, shortNames } = loadCanonicalCurriculum(curriculumDir);
  return [
    '// AUTO-GENERATED by scripts/generate-mobile-curriculum.mjs — DO NOT EDIT MANUALLY.',
    '// Source of truth: src/data/curriculum/*.json',
    '// Verify with: node scripts/generate-mobile-curriculum.mjs --check',
    '',
    'export type GeneratedSyllabusSubjectEntry = {',
    '  readonly code: string;',
    '  readonly name: string;',
    '  readonly semester: number;',
    '  readonly syllabusVersion: string;',
    '  readonly shortName?: string;',
    '  readonly branches?: readonly string[];',
    '  readonly aliases?: readonly string[];',
    '  readonly units?: Readonly<Record<string, string>>;',
    '  readonly sharedSemesters?: readonly number[];',
    '};',
    '',
    'export type GeneratedStaticSubjectEntry = GeneratedSyllabusSubjectEntry & {',
    '  readonly shortName: string;',
    '  readonly branches: readonly string[];',
    '};',
    '',
    `export const GENERATED_SYLLABUS_SUBJECTS: readonly GeneratedSyllabusSubjectEntry[] = ${formatTsValue(syllabusSubjects, 0)};`,
    '',
    `export const GENERATED_SUBJECT_SHORT_NAMES: Readonly<Record<string, string>> = ${formatTsValue(shortNames, 0)};`,
    '',
    `export const GENERATED_EXTRA_STATIC_SUBJECTS: readonly GeneratedStaticSubjectEntry[] = ${formatTsValue(extraStaticSubjects, 0)};`,
    ''
  ].join('\n');
}

function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');
  const expected = renderGeneratedCurriculumTs(DEFAULT_CURRICULUM_DIR);

  if (checkOnly) {
    if (!existsSync(DEFAULT_OUTPUT_PATH)) {
      console.error(`Missing generated file: ${DEFAULT_OUTPUT_PATH}`);
      console.error('Run: node scripts/generate-mobile-curriculum.mjs');
      process.exit(1);
    }
    const actual = readFileSync(DEFAULT_OUTPUT_PATH, 'utf8');
    if (actual !== expected) {
      console.error(`Out of date: ${DEFAULT_OUTPUT_PATH} does not match src/data/curriculum/*.json.`);
      console.error('Run: node scripts/generate-mobile-curriculum.mjs');
      process.exit(1);
    }
    console.log('Curriculum sync OK: mobile/services/generated-curriculum.ts matches src/data/curriculum/*.json.');
    return;
  }

  writeFileSync(DEFAULT_OUTPUT_PATH, expected, 'utf8');
  console.log(`Generated ${DEFAULT_OUTPUT_PATH}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
