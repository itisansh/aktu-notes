import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { InputError } from '../utils/errors.js';

const DEFAULT_CURRICULUM_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../data/curriculum');

const SECTION_MAP = {
  notes: 'notes',
  handwritten: 'handwritten',
  pyq: 'pyq',
  pyqs: 'pyq',
  syllabus: 'syllabus',
  lab: 'notes',
  labs: 'notes'
};

const YEAR_LABELS = {
  1: '1st Year',
  2: '2nd Year',
  3: '3rd Year',
  4: '4th Year'
};

export function sanitizeFolderSegment(name) {
  return String(name || '')
    .replace(/[<>:"/\\|?*]+/g, ' - ')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim();
}

function titleCase(text) {
  return String(text || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b[a-z]/g, (ch) => ch.toUpperCase())
    .replace(/\bpyqs\b/gi, 'PYQs')
    .replace(/\bpyq\b/gi, 'PYQ');
}

export function parseYearSegment(segment) {
  if (!segment) return null;
  const match = /^(?:([1-4])(?:st|nd|rd|th)?\s*year|year[\s_-]*([1-4]))$/i.exec(String(segment).trim());
  return match ? Number(match[1] || match[2]) : null;
}

export function parseSemesterSegment(segment) {
  if (!segment) return null;
  const match = /^(?:sem(?:ester)?[\s_-]*)?([1-8])$/i.exec(String(segment).trim());
  return match ? Number(match[1]) : null;
}

function isOneShotText(value) {
  return /(?:^|[\s_.:()\[\]-])one[\s_-]*shot(?=$|[\s_.:()\[\]-])/i.test(String(value || ''));
}

function isHandwrittenText(value) {
  return /(?:^|[\s_.:()\[\]-])handwritten(?=$|[\s_.:()\[\]-])/i.test(String(value || ''));
}

function parseUnitFolder(segment) {
  if (!segment) return null;
  const trimmed = String(segment).trim();
  if (/^(?:all[\s_-]*units?|one[\s_-]*shot|oneshot)$/i.test(trimmed)) return 'ALL';
  const match = /^(?:unit|u)[\s_-]*([0-9]+)$/i.exec(trimmed);
  return match ? match[1] : null;
}

function normalizeCodeKey(value) {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, '');
}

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

function normalizeUnitMap(units) {
  if (!units) return undefined;
  if (Array.isArray(units)) {
    return Object.fromEntries(units.map((u) => [String(u.unit), u.title]));
  }
  return units;
}

function expandBranchGroup(entry, branchGroups = {}) {
  const groupName = typeof entry?.branchGroup === 'string' ? entry.branchGroup.trim().toUpperCase() : '';
  const groupBranches = groupName && Array.isArray(branchGroups[groupName]) ? branchGroups[groupName] : [];
  const rawBranches = Array.isArray(entry?.branches) ? entry.branches : [];
  if (!groupBranches.length && !rawBranches.length) return undefined;
  return normalizeBranches([...rawBranches, ...groupBranches]);
}

function loadExtraCurriculum(curriculumDir = DEFAULT_CURRICULUM_DIR) {
  const extraPath = join(curriculumDir, 'extra-subjects.json');
  if (!existsSync(extraPath)) {
    return { branchGroups: {}, legacyAliases: {}, subjects: [], byCode: new Map() };
  }
  const parsed = JSON.parse(readFileSync(extraPath, 'utf8'));
  const branchGroups = parsed?.branchGroups && typeof parsed.branchGroups === 'object' ? parsed.branchGroups : {};
  const legacyAliases = parsed?.legacyAliases && typeof parsed.legacyAliases === 'object' ? parsed.legacyAliases : {};
  const rawSubjects = Array.isArray(parsed?.subjects) ? parsed.subjects : [];
  const subjects = rawSubjects
    .filter((item) => item && typeof item === 'object' && item.code && item.name)
    .map((item) => {
      const code = String(item.code).trim().toUpperCase();
      const expandedBranches = expandBranchGroup(item, branchGroups);
      return {
        ...item,
        code,
        ...(item.shortName ? { shortName: String(item.shortName).trim().toUpperCase() } : {}),
        ...(expandedBranches ? { branches: expandedBranches } : {})
      };
    });
  const byCode = new Map(subjects.map((item) => [item.code, item]));
  return { branchGroups, legacyAliases, subjects, byCode };
}

const DEFAULT_EXTRA_CURRICULUM = loadExtraCurriculum(DEFAULT_CURRICULUM_DIR);

/**
 * Loads canonical AKTU syllabus JSON files and subject overrides synchronously.
 */
export function loadCurriculumCatalog(curriculumDir = DEFAULT_CURRICULUM_DIR) {
  const subjects = {};
  const yearMeta = {};
  const extraCurriculum =
    curriculumDir === DEFAULT_CURRICULUM_DIR
      ? DEFAULT_EXTRA_CURRICULUM
      : loadExtraCurriculum(curriculumDir);
  if (existsSync(curriculumDir)) {
    const branchGroups = extraCurriculum.branchGroups;
    const files = readdirSync(curriculumDir)
      .filter((name) => /^syllabus-.*\.json$/i.test(name))
      .sort();

    for (const file of files) {
      const syllabus = JSON.parse(readFileSync(join(curriculumDir, file), 'utf8'));
      if (!syllabus?.semesters) continue;
      if (syllabus.year != null) {
        yearMeta[Number(syllabus.year)] = {
          syllabusVersion: syllabus.syllabusVersion,
          branches: syllabus.branches,
          programme: syllabus.programme || 'B.Tech'
        };
      }
      for (const [semKey, semData] of Object.entries(syllabus.semesters)) {
        const semester = Number(semKey);
        for (const item of semData.subjects || []) {
          if (!item?.code || !item?.name) continue;
          const code = String(item.code).trim().toUpperCase();
          const unitMap = normalizeUnitMap(item.units);
          const expandedBranches =
            expandBranchGroup(item, branchGroups) || normalizeBranches(syllabus.branches, ['CSE']);
          subjects[code] = {
            name: item.name,
            code,
            programme: syllabus.programme || 'B.Tech',
            branches: expandedBranches,
            semester,
            syllabusVersion: syllabus.syllabusVersion || '2024-25',
            ...(item.shortName ? { shortName: String(item.shortName).trim().toUpperCase() } : {}),
            ...(item.category ? { category: item.category } : {}),
            ...(Array.isArray(item.aliases) && item.aliases.length ? { aliases: item.aliases } : {}),
            ...(unitMap ? { units: unitMap } : {})
          };
        }
      }
    }

    const overridesPath = join(curriculumDir, 'subjects.json');
    if (existsSync(overridesPath)) {
      const overrides = JSON.parse(readFileSync(overridesPath, 'utf8'));
      for (const [key, override] of Object.entries(overrides)) {
        if (!override || typeof override !== 'object') continue;
        const codeKey = String(override.code || key).trim().toUpperCase();
        const existing = subjects[codeKey] || subjects[key];
        if (key !== codeKey && subjects[key]) delete subjects[key];
        const overrideUnits = normalizeUnitMap(override.units);
        const expandedOverrideBranches = expandBranchGroup(override, branchGroups);
        subjects[codeKey] = {
          ...(existing || {}),
          ...override,
          code: codeKey,
          ...(expandedOverrideBranches ? { branches: expandedOverrideBranches } : {}),
          ...(override.shortName
            ? { shortName: String(override.shortName).trim().toUpperCase() }
            : existing?.shortName
              ? { shortName: existing.shortName }
              : {}),
          ...(overrideUnits ? { units: overrideUnits } : existing?.units ? { units: existing.units } : {})
        };
      }
    }
  }
  return { subjects, yearMeta, extraCurriculum };
}

function matchesSubjectEntry(item, { rawName, rawCode, trimmed }, extraCurriculum = DEFAULT_EXTRA_CURRICULUM) {
  const rawNameLower = rawName.toLowerCase();
  const trimmedLower = trimmed.toLowerCase();
  const codeCandidates = [rawCode, trimmed].filter(Boolean).map(normalizeCodeKey);

  if (item.code && codeCandidates.includes(normalizeCodeKey(item.code))) return true;

  // Explicit subject codes must never be hijacked by another course's name or word alias across semesters.
  if (rawCode) {
    const legacyCodes = extraCurriculum?.legacyAliases?.[String(item.code || '').toUpperCase()] || [];
    if (legacyCodes.some(code => codeCandidates.includes(normalizeCodeKey(code)))) return true;
    if (Array.isArray(item.aliases)) {
      return item.aliases.some((alias) => {
        const s = String(alias || '');
        return /\d{2}/.test(s) && /^[A-Z0-9 _-]{2,20}$/i.test(s) && codeCandidates.includes(normalizeCodeKey(s));
      });
    }
    return false;
  }

  if (item.name?.toLowerCase() === rawNameLower) return true;
  if (item.name && sanitizeFolderSegment(item.name).toLowerCase() === rawNameLower) return true;
  if (item.shortName && String(item.shortName).trim().toLowerCase() === rawNameLower) return true;
  if (Array.isArray(item.aliases)) {
    return item.aliases.some((alias) => {
      const aliasLower = String(alias).toLowerCase();
      return (
        aliasLower === rawNameLower ||
        aliasLower === trimmedLower ||
        codeCandidates.includes(normalizeCodeKey(alias))
      );
    });
  }
  return false;
}

const DISCONTINUED_LEGACY_CODE_RE = /^(?:KOT05\d|KOT601|KCS072|KOE031|KOE036|KOE041|KOE046)$/i;

function defaultSyllabusVersionForSemester(semester, fallback = '2024-25', yearMeta = undefined) {
  const dynamicVersion = yearMeta?.[Math.ceil(semester / 2)]?.syllabusVersion;
  if (typeof dynamicVersion === 'string' && dynamicVersion.trim()) {
    return dynamicVersion.trim();
  }
  if (semester === 1 || semester === 2) return '2026-27';
  if (semester === 3 || semester === 4) return '2023-24';
  if (semester === 5 || semester === 6) return '2024-25';
  if (semester === 7 || semester === 8) return '2025-26';
  return fallback;
}

function inferCategory(code, existingCategory) {
  if (existingCategory) return String(existingCategory).trim().slice(0, 120);
  if (/^(?:BOE|KOE)/i.test(code)) return 'Open Elective';
  return undefined;
}

/**
 * Parses subject folders formatted as "<Subject Name> (<CODE>)" or "<CODE> - <Subject Name>".
 */
export function parseSubjectFolderSegment(segment, subjects, semester, defaults = {}) {
  const trimmed = String(segment || '').trim();
  const codeInParens = /^(.*?)\s*\(([A-Z0-9 _-]{2,40})\)$/i.exec(trimmed);
  const codePrefix = !codeInParens
    ? /^([A-Z]{2,6}[0-9]{2,4}[A-Z0-9_-]{0,10})(?:\s*[-–—:]\s*|\s+)(.+)$/i.exec(trimmed)
    : null;

  const rawName = codeInParens ? codeInParens[1].trim() : codePrefix ? codePrefix[2].trim() : trimmed;
  const rawCode = codeInParens
    ? codeInParens[2].trim().toUpperCase()
    : codePrefix
      ? codePrefix[1].trim().toUpperCase()
      : null;
  const normalizedRawCode = rawCode ? normalizeCodeKey(rawCode) : null;

  const extraCurriculum = defaults.extraCurriculum || DEFAULT_EXTRA_CURRICULUM;
  const extraSubjects = Array.isArray(extraCurriculum.subjects) ? extraCurriculum.subjects : [];
  const legacyAliases =
    extraCurriculum.legacyAliases && typeof extraCurriculum.legacyAliases === 'object'
      ? extraCurriculum.legacyAliases
      : {};
  const extraByCode =
    extraCurriculum.byCode instanceof Map
      ? extraCurriculum.byCode
      : new Map(extraSubjects.map((item) => [item.code, item]));
  const entries = [...Object.values(subjects), ...extraSubjects];
  const directCandidate =
    (rawCode && (subjects[rawCode] || subjects[normalizedRawCode] || extraSubjects.find(e => e.code === rawCode || normalizeCodeKey(e.code) === normalizedRawCode))) ||
    subjects[trimmed] ||
    subjects[normalizeCodeKey(trimmed)];
  const directMatch =
    directCandidate && (!semester || Number(directCandidate.semester) === Number(semester))
      ? directCandidate
      : null;

  const exactCodeMatch = normalizedRawCode
    ? entries.find((item) => Number(item.semester) === Number(semester) && normalizeCodeKey(item.code) === normalizedRawCode) ||
      entries.find((item) => normalizeCodeKey(item.code) === normalizedRawCode)
    : null;

  const rawNameLower = rawName.toLowerCase();
  const isExactName = (item) =>
    item.name?.toLowerCase() === rawNameLower ||
    (item.name && sanitizeFolderSegment(item.name).toLowerCase() === rawNameLower);

  const isBlockedAliasCollision = (item) =>
    (normalizedRawCode === 'BOE309' || normalizedRawCode === 'BOE409' || normalizedRawCode === 'KOE038' || normalizedRawCode === 'KOE048') &&
    /^AEC[12]01A$/i.test(String(item.code || ''));

  const filteredEntries = entries.filter((item) => !isBlockedAliasCollision(item));
  const lookup =
    directMatch ||
    exactCodeMatch ||
    (!rawCode
      ? filteredEntries.find((item) => Number(item.semester) === Number(semester) && isExactName(item)) ||
        filteredEntries.find((item) => isExactName(item))
      : null) ||
    filteredEntries.find(
      (item) => Number(item.semester) === Number(semester) && matchesSubjectEntry(item, { rawName, rawCode, trimmed }, extraCurriculum)
    ) ||
    filteredEntries.find((item) => matchesSubjectEntry(item, { rawName, rawCode, trimmed }, extraCurriculum));

  const name = lookup?.name || rawName;
  const code = (lookup?.code || rawCode || '').toUpperCase();
  if (!code) {
    throw new InputError(`Cannot determine subject code for "${segment}". Name it "Subject Name (CODE)" or "CODE - Subject Name".`);
  }

  // When a legacy cross-semester alias resolved to a canonical subject (e.g. KOT063 -> BCAI501, BCS201 -> ACS101),
  // keep the canonical subject's semester instead of creating a duplicate wrong-semester Subject document.
  const isCrossSemAliasMatch = Boolean(
    lookup?.semester &&
    rawCode &&
    lookup?.code &&
    normalizeCodeKey(rawCode) !== normalizeCodeKey(lookup.code)
  );
  const resolvedSemester = Number((isCrossSemAliasMatch ? lookup.semester : semester) || lookup?.semester);
  if (!Number.isInteger(resolvedSemester) || resolvedSemester < 1 || resolvedSemester > 8) {
    throw new InputError(`Invalid semester (${resolvedSemester}) for "${segment}".`);
  }

  const extraMeta = extraByCode.get(code) || {};
  const defaultBranch = defaults.branch || 'CSE';
  const lookupBranches = Array.isArray(lookup?.branches)
    ? lookup.branches
    : Array.isArray(extraMeta.branches)
      ? extraMeta.branches
      : [];
  const mergedBranches = ((extraMeta.strictBranches || lookup?.strictBranches) && lookupBranches.length > 0 && defaultBranch === 'CSE')
    ? lookupBranches
    : lookupBranches.includes(defaultBranch)
      ? lookupBranches
      : defaults.explicitBranch
        ? normalizeBranches([defaultBranch, ...lookupBranches])
        : normalizeBranches(lookupBranches, [defaultBranch]);

  const isDiscontinuedLegacy = Boolean(lookup?.discontinued || extraMeta.discontinued || DISCONTINUED_LEGACY_CODE_RE.test(code));
  const category = inferCategory(code, lookup?.category || extraMeta.category);
  const resolvedShortName = String(lookup?.shortName || extraMeta.shortName || '').trim().toUpperCase();
  const mergedAliases = [...new Set([
    ...(Array.isArray(lookup?.aliases) ? lookup.aliases : []),
    ...(Array.isArray(extraMeta.aliases) ? extraMeta.aliases : []),
    ...(legacyAliases[code] || [])
  ].map(a => String(a || '').trim()).filter(Boolean))];

  const resolvedSyllabusVersion = isDiscontinuedLegacy
    ? '2022-23'
    : String(
        lookup?.syllabusVersion ||
        extraMeta.syllabusVersion ||
        defaultSyllabusVersionForSemester(resolvedSemester, defaults.syllabusVersion || '2024-25', defaults.yearMeta)
      ).trim().slice(0, 200);

  return {
    subject: {
      name: name.slice(0, 200),
      code: code.slice(0, 200),
      ...(resolvedShortName ? { shortName: resolvedShortName.slice(0, 20) } : {}),
      programme: String(defaults.programme || lookup?.programme || 'B.Tech').trim().slice(0, 200),
      ...(category ? { category } : {}),
      ...(mergedAliases.length ? { aliases: mergedAliases } : {}),
      branches: mergedBranches,
      semester: resolvedSemester,
      syllabusVersion: resolvedSyllabusVersion
    },
    isDiscontinuedLegacy,
    unitTitles: lookup?.units || null
  };
}

function extractUnit(value) {
  const raw = String(value || '');
  const trimmed = raw.trim();
  if (
    /(?:^|[^a-z0-9])all[\s_-]*(?:five|5|1[\s_-]*(?:to|[-–])[\s_-]*5)?[\s_-]*units?(?:$|[^a-z0-9])/i.test(raw) ||
    /(?:^|[^a-z0-9])units?[\s_-]*[1-5](?:[\s_-]*(?:to|and|&|,|unit|u|[-–_])+[\s_-]*[1-5])+(?:$|[^a-z0-9])/i.test(raw)
  ) {
    return 'ALL';
  }
  const match = /(?:^|[^a-z0-9])(?:unit|u)[\s_-]*([0-9]+)(?:$|[^a-z0-9])/i.exec(raw);
  if (match) return match[1];
  if (
    isOneShotText(trimmed) ||
    /(?:^|[^a-z0-9])(?:final|numericals|important[\s_-]*questions?|formulas?)(?:$|[^a-z0-9])/i.test(raw)
  ) {
    return 'ALL';
  }
  return undefined;
}

function extractSession(value) {
  const fourDigit = /(?:^|[^0-9])(20\d{2})\s*[-–]\s*(\d{2,4})(?=$|[^0-9])/.exec(String(value || ''));
  if (fourDigit) {
    const start = fourDigit[1];
    const rawEnd = fourDigit[2];
    const end = rawEnd.length === 4 ? rawEnd.slice(2) : rawEnd;
    return `${start}-${end}`;
  }
  const twoDigit = /(?:^|[^0-9])([1-3]\d)\s*[-–]\s*(\d{2})(?=$|[^0-9])/.exec(String(value || ''));
  if (twoDigit && Number(twoDigit[2]) === (Number(twoDigit[1]) + 1) % 100) {
    return `20${twoDigit[1]}-${twoDigit[2]}`;
  }
  return undefined;
}

function cleanPyqFilenameBase(filenameNoExt) {
  return String(filenameNoExt || '')
    .replace(/(?:\s*\(\d+\))+$/g, '')
    .replace(/(?:^|[-_\s])v\d+$/i, '')
    .trim();
}

function extractPyqParity(filenameNoExt) {
  const trimmed = String(filenameNoExt || '').trim();
  if (/^o(?:[\s_-]+|(?=\d))/i.test(trimmed) || /(?:^|[^a-z0-9])odd(?=$|[^a-z0-9])/i.test(trimmed)) return 'Odd';
  if (/^e(?:[\s_-]+|(?=\d))/i.test(trimmed) || /(?:^|[^a-z0-9])even(?=$|[^a-z0-9])/i.test(trimmed)) return 'Even';
  return undefined;
}

function inferPyqParity(explicitParity, paperCode, subjectSemester) {
  if (explicitParity) return explicitParity;
  const digitMatch = /^[A-Z]+(?:0([1-8])\d|([1-8])\d{2})/i.exec(String(paperCode || ''));
  if (digitMatch) {
    return Number(digitMatch[1] || digitMatch[2]) % 2 === 1 ? 'Odd' : 'Even';
  }
  if (Number.isInteger(subjectSemester) && subjectSemester >= 1 && subjectSemester <= 8) {
    return subjectSemester % 2 === 1 ? 'Odd' : 'Even';
  }
  return undefined;
}

/**
 * Extracts canonical AKTU paper code and Odd/Even semester parity from a PYQ filename.
 */
export function parsePyqMeta(filenameNoExt, examSession, subjectSemester) {
  const withoutCopy = cleanPyqFilenameBase(filenameNoExt);
  const explicitParity = extractPyqParity(withoutCopy);
  const withoutParity = explicitParity ? withoutCopy.replace(/^[oe](?:[\s_-]+|(?=\d))/i, '').trim() : withoutCopy;

  const scanText = withoutParity.replace(/_/g, ' ');
  const sessionStripped = examSession
    ? scanText.replace(new RegExp(examSession.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), ' ')
    : scanText;
  const withoutYears = sessionStripped.replace(/\b20\d{2}\b/g, ' ');
  const codeMatch = /\b([A-Z]{2,4})[\s_-]?(\d{3}[A-Z]?)\b/i.exec(withoutYears);
  const paperCode = codeMatch ? `${codeMatch[1].toUpperCase()}${codeMatch[2].toUpperCase()}` : undefined;
  const examParity = inferPyqParity(explicitParity, paperCode, subjectSemester);

  return {
    ...(paperCode ? { paperCode } : {}),
    ...(examParity ? { examParity } : {})
  };
}

function buildPyqTitle(subjectLabel, filenameNoExt, examSession, subjectSemester, pyqMeta) {
  const withoutCopy = cleanPyqFilenameBase(filenameNoExt);
  const explicitParity = extractPyqParity(withoutCopy);
  const withoutParity = explicitParity ? withoutCopy.replace(/^[oe](?:[\s_-]+|(?=\d))/i, '').trim() : withoutCopy;

  const meta = pyqMeta || parsePyqMeta(filenameNoExt, examSession, subjectSemester);
  const codePart = meta.paperCode ? `${meta.paperCode} ` : '';
  const parityLabel = meta.examParity ? ` (${meta.examParity})` : '';

  if (examSession) {
    return `${subjectLabel} — ${codePart}${examSession}${parityLabel} [PYQ]`.slice(0, 200);
  }

  const cleaned = withoutParity
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/(?:\s*\[pyq\])+$/i, '')
    .trim();
  const base = `${subjectLabel} — ${titleCase(cleaned) || 'PYQ'}${parityLabel}`;
  const titled = /\[pyq\]$/i.test(base) ? base : `${base} [PYQ]`;
  return titled.slice(0, 200);
}

function normalizeOneShotSpacing(text) {
  return String(text || '').replace(/\bone[\s_-]*shot\b|\boneshot\b/gi, 'One Shot').replace(/\s+/g, ' ').trim();
}

function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cleanNoteFilename(rawCleaned, subjectLabel, unit, hasOneShot) {
  let cleaned = hasOneShot ? normalizeOneShotSpacing(rawCleaned) : rawCleaned;

  // Strip redundant leading subject code (e.g. BAS102, BCS502, AAS101E)
  cleaned = cleaned.replace(/^[A-Z]{2,5}\d{3}[A-Z]?\b[\s:–—-]*/i, '').trim();

  // Strip redundant leading subject short label when followed by separator/space
  if (subjectLabel && subjectLabel.length >= 2) {
    cleaned = cleaned.replace(new RegExp(`^${escapeRegExp(subjectLabel)}(?:\\s+|[\\s:–—-]+)`, 'i'), '').trim();
  }

  // Strip One Shot tokens when hasOneShot is true so One Shot is emitted once cleanly without duplicates
  if (hasOneShot) {
    cleaned = cleaned
      .replace(/(?:^|[\s:–—-]+)one\s+shot(?=$|[\s:–—-]+)/gi, ' ')
      .replace(/^[\s:–—-]+|[\s:–—-]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Strip leading/trailing duplicate Unit <N> / U<N> (or All Units) when unit is already known
  if (unit === 'ALL') {
    cleaned = cleaned
      .replace(/^all[\s_-]*(?:five|5|1[\s_-]*(?:to|[-–])[\s_-]*5)?[\s_-]*units?\b[\s:–—-]*/i, '')
      .replace(/[\s:–—-]*all[\s_-]*(?:five|5|1[\s_-]*(?:to|[-–])[\s_-]*5)?[\s_-]*units?$/i, '')
      .trim();
  } else if (unit) {
    const unitPattern = escapeRegExp(String(unit));
    cleaned = cleaned
      .replace(new RegExp(`^(?:unit|u)\\s*${unitPattern}\\b[\\s:–—-]*`, 'i'), '')
      .replace(new RegExp(`[\\s:–—-]*(?:unit|u)\\s*${unitPattern}$`, 'i'), '')
      .trim();
  }

  return cleaned.replace(/^[\s:–—-]+|[\s:–—-]+$/g, '').replace(/\s+/g, ' ').trim();
}

function buildMaterialTitle(subjectLabel, type, filenameNoExt, unit, unitTitles, hasOneShot, subjectSemester) {
  if (type === 'pyq') {
    const examSession = extractSession(filenameNoExt);
    const pyqMeta = parsePyqMeta(filenameNoExt, examSession, subjectSemester);
    return buildPyqTitle(subjectLabel, filenameNoExt, examSession, subjectSemester, pyqMeta);
  }
  const withoutVersion = String(filenameNoExt || '').replace(/(?:^|[-_\s])v\d+$/i, '').trim();
  const rawCleaned = withoutVersion.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  const cleaned = cleanNoteFilename(rawCleaned, subjectLabel, unit, hasOneShot);
  const isGenericUnit =
    /^(?:(?:unit|u)[\s_-]*\d+(?:[\s_-]+(?:notes?|handwritten|one[\s_-]*shot|oneshot|pdf))?|notes?|handwritten|one[\s_-]*shot|oneshot|pdf)$/i.test(
      cleaned
    ) ||
    /^(?:(?:unit|u)[\s_-]*\d+(?:[\s_-]+(?:notes?|handwritten|one[\s_-]*shot|oneshot|pdf))?|notes?|handwritten|one[\s_-]*shot|oneshot|pdf)$/i.test(
      withoutVersion
    );
  const isGenericAll =
    /^(?:all[\s_-]*units?|one[\s_-]*shot|oneshot)$/i.test(cleaned) ||
    /^(?:all[\s_-]*units?|one[\s_-]*shot|oneshot)$/i.test(withoutVersion);
  const baseLabel = type === 'handwritten' ? 'Handwritten Notes' : 'Notes';
  const oneShotLabel = hasOneShot ? `One Shot ${baseLabel}` : baseLabel;

  if (unit === 'ALL') {
    if (!cleaned || isGenericAll || isGenericUnit) {
      return `${subjectLabel} — ${hasOneShot ? oneShotLabel : `All Units ${baseLabel}`}`.slice(0, 200);
    }
    const prefix = hasOneShot ? 'One Shot: ' : 'All Units: ';
    return `${subjectLabel} — ${prefix}${cleaned}`.slice(0, 200);
  }

  if (unit) {
    const syllabusUnitTitle = unitTitles?.[String(unit)];
    if (!cleaned || isGenericUnit) {
      if (hasOneShot) return `${subjectLabel} — Unit ${unit} ${oneShotLabel}`.slice(0, 200);
      return (syllabusUnitTitle
        ? `${subjectLabel} — Unit ${unit}: ${syllabusUnitTitle}`
        : `${subjectLabel} — Unit ${unit} ${baseLabel}`).slice(0, 200);
    }
    const oneShotTag = hasOneShot ? 'One Shot: ' : '';
    if (/^(?:unit|u)\s*\d+/i.test(cleaned)) {
      return `${subjectLabel} — ${oneShotTag}${cleaned}`.slice(0, 200);
    }
    return `${subjectLabel} — Unit ${unit}: ${oneShotTag}${cleaned}`.slice(0, 200);
  }

  if (type === 'syllabus' && (!cleaned || /^syllabus/i.test(cleaned))) {
    return `${subjectLabel} — Syllabus`.slice(0, 200);
  }
  if (hasOneShot) {
    return `${subjectLabel} — One Shot: ${titleCase(cleaned || type)}`.slice(0, 200);
  }
  if (cleaned.toLowerCase().includes(subjectLabel.toLowerCase())) {
    return cleaned.slice(0, 200);
  }
  return `${subjectLabel} — ${titleCase(cleaned || type)}`.slice(0, 200);
}

/**
 * Parses a relative Google Drive path inside AKTU Notes Library into canonical Subject & Material metadata.
 * Supports optional <Programme>/<Branch>/ prefix and both Year-first and legacy Educator-first Notes trees.
 */
export function parseDrivePath(drivePath, catalog = loadCurriculumCatalog()) {
  const parts = String(drivePath || '').split('/').map(s => s.trim()).filter(Boolean);
  if (parts.length < 3) {
    throw new InputError(`Drive path is too shallow: "${drivePath}".`);
  }

  let sectionIdx = -1;
  for (let i = 0; i <= Math.min(2, parts.length - 1); i++) {
    if (SECTION_MAP[parts[i].toLowerCase()]) {
      sectionIdx = i;
      break;
    }
  }
  if (sectionIdx === -1) {
    throw new InputError(`Expected Notes/, Handwritten/, PYQs/, Syllabus/, or Labs/ in "${drivePath}".`);
  }

  const programme = sectionIdx >= 1 ? parts[0] : 'B.Tech';
  const explicitBranch = sectionIdx >= 2;
  const branch = explicitBranch ? parts[1].toUpperCase() : 'CSE';
  const sectionRoot = parts[sectionIdx];
  const baseType = SECTION_MAP[sectionRoot.toLowerCase()];
  const rest = parts.slice(sectionIdx + 1);
  const { subjects, yearMeta, extraCurriculum = DEFAULT_EXTRA_CURRICULUM } = catalog;

  // Year-level Syllabus: Syllabus/<Year>/<file>.pdf
  if (baseType === 'syllabus' && rest.length === 2 && parseYearSegment(rest[0]) !== null) {
    const year = parseYearSegment(rest[0]);
    const fileName = rest[1];
    const filenameNoExt = fileName.replace(/\.pdf$/i, '');
    const cleaned = filenameNoExt.replace(/(?:^|[-_\s])v\d+$/i, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    const yearLabel = YEAR_LABELS[year];
    const yearConfig = yearMeta[year];
    const firstSem = (year - 1) * 2 + 1;
    const examSession = extractSession(filenameNoExt);
    const title = (!cleaned || /^syllabus/i.test(cleaned)
      ? `${yearLabel} ${programme} Syllabus`
      : cleaned.toLowerCase().includes('year')
        ? cleaned
        : `${yearLabel} — ${cleaned}`).slice(0, 200);

    return {
      title,
      type: 'syllabus',
      source: 'AKTU',
      status: 'published',
      isOneShot: false,
      subject: {
        name: `${yearLabel} ${programme} Syllabus`,
        code: `SYLLABUS-Y${year}`,
        shortName: `SYLY${year}`,
        aliases: [`SYLY${year}`],
        programme: programme.slice(0, 200),
        branches: explicitBranch ? normalizeBranches([branch]) : normalizeBranches(yearConfig?.branches, [branch]),
        semester: firstSem,
        syllabusVersion: String(yearConfig?.syllabusVersion || examSession || '2024-25').slice(0, 200)
      }
    };
  }

  if (rest.length < 4) {
    throw new InputError(`Incomplete folder layout for "${drivePath}".`);
  }

  let year = null;
  let semester = null;
  let subjectSegment = null;
  let educator = null;
  let tail = [];

  if (baseType === 'pyq' || /^labs?$/i.test(sectionRoot)) {
    let idx = 0;
    year = parseYearSegment(rest[idx]);
    if (year !== null) idx++;
    semester = parseSemesterSegment(rest[idx]);
    if (semester !== null) idx++;
    subjectSegment = rest[idx];
    tail = rest.slice(idx + 1);
    educator = baseType === 'pyq' ? 'AKTU' : 'AKTU Lab';
  } else if (parseYearSegment(rest[0]) !== null) {
    // New intuitive Year-first structure: Notes/<Year>/<Sem N>/<Subject>/<Educator>/...
    year = parseYearSegment(rest[0]);
    semester = parseSemesterSegment(rest[1]);
    if (semester === null) {
      throw new InputError(`Missing semester folder (e.g. "Sem 5") in "${drivePath}".`);
    }
    subjectSegment = rest[2];
    if (rest.length < 5) {
      throw new InputError(`Expected <Educator>/<file>.pdf inside subject folder in "${drivePath}".`);
    }
    educator = rest[3];
    tail = rest.slice(4);
  } else {
    // Legacy Educator-first structure: Notes/<Educator>/<Year>/<Sem N>/<Subject>/...
    educator = rest[0];
    let idx = 1;
    year = parseYearSegment(rest[idx]);
    if (year !== null) idx++;
    semester = parseSemesterSegment(rest[idx]);
    if (semester === null) {
      throw new InputError(`Missing semester folder (e.g. "Sem 5") in "${drivePath}".`);
    }
    idx++;
    subjectSegment = rest[idx];
    tail = rest.slice(idx + 1);
  }

  if (!subjectSegment || tail.length < 1) {
    throw new InputError(`Missing subject folder or PDF filename in "${drivePath}".`);
  }
  if (year !== null && semester !== null) {
    const expectedMin = (year - 1) * 2 + 1;
    if (semester !== expectedMin && semester !== expectedMin + 1) {
      throw new InputError(`Semester ${semester} does not belong to Year ${year} in "${drivePath}".`);
    }
  }

  const { subject, isDiscontinuedLegacy, unitTitles } = parseSubjectFolderSegment(subjectSegment, subjects, semester, {
    programme,
    branch,
    explicitBranch,
    yearMeta,
    extraCurriculum
  });
  if (year !== null) {
    const expectedMin = (year - 1) * 2 + 1;
    if (subject.semester !== expectedMin && subject.semester !== expectedMin + 1) {
      throw new InputError(`Semester ${subject.semester} does not belong to Year ${year} in "${drivePath}".`);
    }
  }

  const subfolders = tail.slice(0, -1);
  const fileName = tail[tail.length - 1];
  const filenameNoExt = fileName.replace(/\.pdf$/i, '');

  const hasHandwrittenFolder = subfolders.some((folder) => /^handwritten$/i.test(folder) || isHandwrittenText(folder));
  const hasOneShotFolder = subfolders.some((folder) => isOneShotText(folder));
  const unitFolder = subfolders.map(parseUnitFolder).find(Boolean) || null;

  let resolvedType = baseType;
  if (baseType === 'notes' || baseType === 'handwritten') {
    resolvedType = (baseType === 'handwritten' || hasHandwrittenFolder || isHandwrittenText(filenameNoExt))
      ? 'handwritten'
      : 'notes';
  }

  const unit = (resolvedType === 'notes' || resolvedType === 'handwritten')
    ? (extractUnit(filenameNoExt) ?? unitFolder ?? (hasOneShotFolder ? 'ALL' : undefined))
    : undefined;
  const examSession = resolvedType === 'pyq' ? extractSession(filenameNoExt) : undefined;
  const pyqMeta = resolvedType === 'pyq' ? parsePyqMeta(filenameNoExt, examSession, subject.semester) : null;
  const hasOneShot = hasOneShotFolder || isOneShotText(filenameNoExt);

  const title = resolvedType === 'pyq'
    ? buildPyqTitle(subject.shortName || subject.code || subject.name, filenameNoExt, examSession, subject.semester, pyqMeta)
    : buildMaterialTitle(subject.shortName || subject.name, resolvedType, filenameNoExt, unit, unitTitles, hasOneShot, subject.semester);

  return {
    title,
    type: resolvedType,
    source: String(educator || 'AKTU').trim().slice(0, 200),
    status: isDiscontinuedLegacy ? 'draft' : 'published',
    isOneShot: hasOneShot,
    subject,
    ...(unit ? { unit } : {}),
    ...(examSession ? { examSession } : {}),
    ...(pyqMeta?.paperCode ? { paperCode: pyqMeta.paperCode } : {}),
    ...(pyqMeta?.examParity ? { examParity: pyqMeta.examParity } : {})
  };
}
