import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';

const ROOT = dirname(fileURLToPath(import.meta.url));
const MANIFEST_PATH = join(ROOT, 'manifest', 'materials.json');
const STATE_PATH = join(ROOT, '.sync-state.json');
const CONFIG_PATH = join(ROOT, 'config.json');
const SUBJECTS_PATH = join(ROOT, 'subjects.json');

const MAX_PDF_BYTES = 25 * 1024 * 1024;
const BATCH_LIMIT = 400;
const MANIFEST_BATCH_MAX_BYTES = 750 * 1024;
const TAR_BATCH_MAX_BYTES = 40 * 1024 * 1024;
const TAR_BATCH_MAX_FILES = 100;
const DELETE_BATCH_LIMIT = 100;

const SECTION_MAP = {
  notes: 'notes',
  handwritten: 'handwritten',
  'one shot': 'notes',
  'one-shot': 'notes',
  oneshot: 'notes',
  pyq: 'pyq',
  pyqs: 'pyq',
  syllabus: 'syllabus'
};

const YEAR_LABELS = {
  1: '1st Year',
  2: '2nd Year',
  3: '3rd Year',
  4: '4th Year'
};

const DEFAULT_EDUCATORS = ['Multi Atoms', 'Core Concepts', 'Bitwise Learning'];
const UNIT_FOLDERS = ['Unit 1', 'Unit 2', 'Unit 3', 'Unit 4', 'Unit 5', 'All Units', 'One Shot'];

function configuredEducators(config = {}) {
  if (Array.isArray(config.educators)) {
    const cleaned = Array.from(new Set(config.educators.map((item) => String(item || '').trim()).filter(Boolean)));
    if (cleaned.length > 0) return cleaned;
  }
  return DEFAULT_EDUCATORS;
}

function resolveEducatorSource(folderEducator, overrideSource, sectionRoot, config, relPosix) {
  if (overrideSource) return String(overrideSource).trim().slice(0, 200);
  const allowed = configuredEducators(config);
  const normalized = String(folderEducator || '').trim().toLowerCase();
  const matched = normalized ? allowed.find((name) => name.toLowerCase() === normalized) : undefined;
  if (!matched) {
    throw new Error(
      `Expected educator folder (${allowed.join(', ')}) under "${sectionRoot}/" in "${relPosix}".`
    );
  }
  return matched.slice(0, 200);
}

function resolveNotesDir(config) {
  let configured = String(config.localNotesDir || './notes').trim();
  if (process.platform === 'win32') {
    const wslMatch = /^\/mnt\/([a-z])\/(.*)$/i.exec(configured);
    if (wslMatch) {
      configured = `${wslMatch[1].toUpperCase()}:\\${wslMatch[2].replace(/\//g, '\\')}`;
    }
  } else {
    const winMatch = /^([a-z]):[\\/](.*)$/i.exec(configured);
    if (winMatch) {
      configured = `/mnt/${winMatch[1].toLowerCase()}/${winMatch[2].replace(/\\/g, '/')}`;
    }
  }
  return isAbsolute(configured) ? configured : resolve(ROOT, configured);
}

function sanitizeFolderSegment(name) {
  return String(name || '')
    .replace(/[<>:"/\\|?*]+/g, ' - ')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim();
}

function posixQuote(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

function titleCase(text) {
  return text
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

function parseYear(segment) {
  if (!segment) return null;
  const match = /^(?:([1-4])(?:st|nd|rd|th)?\s*year|year[\s_-]*([1-4]))$/i.exec(segment.trim());
  return match ? Number(match[1] || match[2]) : null;
}

function parseSemester(segment) {
  if (!segment) return null;
  const match = /^(?:sem(?:ester)?[\s_-]*)?([1-8])$/i.exec(segment.trim());
  return match ? Number(match[1]) : null;
}

function isOneShotText(value) {
  return /(?:^|[\s_.:()\[\]-])one[\s_-]*shot(?=$|[\s_.:()\[\]-])/i.test(String(value || ''));
}

function parseUnitFolder(segment) {
  if (!segment) return null;
  const trimmed = segment.trim();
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

function matchesSubjectEntry(item, { rawName, rawCode, trimmed }) {
  const rawNameLower = rawName.toLowerCase();
  const trimmedLower = trimmed.toLowerCase();
  const codeCandidates = [rawCode, trimmed].filter(Boolean).map(normalizeCodeKey);

  if (item.code && codeCandidates.includes(normalizeCodeKey(item.code))) return true;
  if (item.name?.toLowerCase() === rawNameLower) return true;
  if (item.name && sanitizeFolderSegment(item.name).toLowerCase() === rawNameLower) return true;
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

function parseSubjectFolder(segment, subjects, semester, config) {
  const trimmed = segment.trim();
  const codeInParens = /^(.*?)\s*\(([A-Z0-9 _-]{2,40})\)$/i.exec(trimmed);
  const rawName = codeInParens ? codeInParens[1].trim() : trimmed;
  const rawCode = codeInParens ? codeInParens[2].trim().toUpperCase() : null;
  const normalizedRawCode = rawCode ? normalizeCodeKey(rawCode) : null;

  const entries = Object.values(subjects);
  const directCandidate =
    (rawCode && (subjects[rawCode] || subjects[normalizedRawCode])) ||
    subjects[trimmed] ||
    subjects[normalizeCodeKey(trimmed)];
  const directMatch =
    directCandidate && (!semester || Number(directCandidate.semester) === Number(semester))
      ? directCandidate
      : null;

  const lookup =
    directMatch ||
    entries.find(
      (item) => Number(item.semester) === Number(semester) && matchesSubjectEntry(item, { rawName, rawCode, trimmed })
    ) ||
    entries.find((item) => matchesSubjectEntry(item, { rawName, rawCode, trimmed }));

  const name = lookup?.name || rawName;
  const code = (lookup?.code || rawCode || '').toUpperCase();
  if (!code) {
    throw new Error(
      `Cannot determine subject code for "${segment}". Name the folder like "Subject Name (BCS501)" or add it to subjects.json.`
    );
  }

  const resolvedSemester = Number(semester || lookup?.semester);
  if (!Number.isInteger(resolvedSemester) || resolvedSemester < 1 || resolvedSemester > 8) {
    throw new Error(`Invalid semester (${resolvedSemester}) for "${segment}".`);
  }

  return {
    subject: {
      name: name.slice(0, 200),
      code: code.slice(0, 200),
      branches: normalizeBranches(lookup?.branches, config.defaultBranches || ['CSE']),
      semester: resolvedSemester,
      syllabusVersion: String(lookup?.syllabusVersion || config.defaultSyllabusVersion || '2024-25').trim().slice(0, 200)
    },
    unitTitles: lookup?.units || null
  };
}

function extractUnit(filenameNoExt) {
  const match = /(?:^|[^a-z0-9])(?:unit|u)[\s_-]*([0-9]+)(?:$|[^a-z0-9])/i.exec(filenameNoExt);
  if (match) return match[1];
  const trimmed = filenameNoExt.trim();
  if (/^all[\s_-]*units?$/i.test(trimmed) || isOneShotText(trimmed)) return 'ALL';
  return undefined;
}

function noteSuffix(type, hasOneShot, allUnits = false) {
  const base = type === 'handwritten' ? 'Handwritten Notes' : 'Notes';
  if (hasOneShot) return `One Shot ${base}`;
  return allUnits ? `All Units ${base}` : base;
}

function extractSession(filenameNoExt) {
  const fourDigit = /(?:^|[^0-9])(20\d{2})\s*[-–]\s*(\d{2,4})(?=$|[^0-9])/.exec(filenameNoExt);
  if (fourDigit) {
    const start = fourDigit[1];
    const rawEnd = fourDigit[2];
    const end = rawEnd.length === 4 ? rawEnd.slice(2) : rawEnd;
    return `${start}-${end}`;
  }
  const twoDigit = /(?:^|[^0-9])([1-3]\d)\s*[-–]\s*(\d{2})(?=$|[^0-9])/.exec(filenameNoExt);
  if (twoDigit && Number(twoDigit[2]) === (Number(twoDigit[1]) + 1) % 100) {
    return `20${twoDigit[1]}-${twoDigit[2]}`;
  }
  return undefined;
}

function extractPyqParity(filenameNoExt) {
  const trimmed = String(filenameNoExt || '').trim();
  if (/^o(?:[\s_-]+|(?=\d))/i.test(trimmed)) return 'Odd';
  if (/^e(?:[\s_-]+|(?=\d))/i.test(trimmed)) return 'Even';
  return undefined;
}

function buildPyqTitle(subjectName, filenameNoExt, examSession) {
  const withoutCopy = String(filenameNoExt || '')
    .replace(/(?:\s*\(\d+\))+$/g, '')
    .replace(/(?:^|[-_\s])v\d+$/i, '')
    .trim();
  const parity = extractPyqParity(withoutCopy);
  const withoutParity = parity ? withoutCopy.replace(/^[oe](?:[\s_-]+|(?=\d))/i, '').trim() : withoutCopy;

  const codeMatch = /\b([A-Z]{2,4})[\s_-]?(\d{3}[A-Z]?)\b/i.exec(withoutParity);
  const paperCode = codeMatch ? `${codeMatch[1].toUpperCase()}${codeMatch[2].toUpperCase()}` : '';
  const parityLabel = parity ? ` (${parity})` : '';

  if (examSession) {
    const codePart = paperCode ? `${paperCode} ` : '';
    return `${subjectName} — ${codePart}${examSession}${parityLabel} PYQ`.slice(0, 200);
  }

  const cleaned = withoutParity
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.toLowerCase().includes(subjectName.toLowerCase())) {
    return `${cleaned}${parityLabel}`.slice(0, 200);
  }
  return `${subjectName} — ${titleCase(cleaned || 'PYQ')}${parityLabel}`.slice(0, 200);
}

function buildTitle(subjectName, type, filenameNoExt, unit, examSession, unitTitles, isOneShotContext = false) {
  if (type === 'pyq') {
    return buildPyqTitle(subjectName, filenameNoExt, examSession);
  }
  const withoutVersion = filenameNoExt.replace(/(?:^|[-_\s])v\d+$/i, '').trim();
  const isGenericUnit =
    /^(?:(?:unit|u)[\s_-]*\d+(?:[\s_-]+(?:notes?|handwritten|one[\s_-]*shot|oneshot|pdf))?|notes?|handwritten|one[\s_-]*shot|oneshot|pdf)$/i.test(
      withoutVersion
    );
  const isGenericAll = /^(?:all[\s_-]*units?|one[\s_-]*shot|oneshot)$/i.test(withoutVersion);
  const cleaned = withoutVersion
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const hasOneShot = isOneShotContext || isOneShotText(cleaned);

  if (unit === 'ALL') {
    const suffix = noteSuffix(type, hasOneShot, true);
    if (!cleaned || isGenericAll || isGenericUnit) {
      return `${subjectName} — ${suffix}`.slice(0, 200);
    }
    const prefix = hasOneShot && !isOneShotText(cleaned) ? 'One Shot: ' : 'All Units: ';
    return `${subjectName} — ${prefix}${cleaned}`.slice(0, 200);
  }

  if (unit) {
    const suffix = noteSuffix(type, hasOneShot);
    const syllabusUnitTitle = unitTitles?.[String(unit)];
    if (!cleaned || isGenericUnit) {
      if (hasOneShot) {
        return `${subjectName} — Unit ${unit} ${suffix}`.slice(0, 200);
      }
      return (syllabusUnitTitle
        ? `${subjectName} — Unit ${unit}: ${syllabusUnitTitle}`
        : `${subjectName} — Unit ${unit} ${suffix}`).slice(0, 200);
    }
    const oneShotTag = hasOneShot && !isOneShotText(cleaned) ? 'One Shot: ' : '';
    if (/^(?:unit|u)\s*\d+/i.test(cleaned)) {
      return `${subjectName} — ${oneShotTag}${cleaned}`.slice(0, 200);
    }
    return `${subjectName} — Unit ${unit}: ${oneShotTag}${cleaned}`.slice(0, 200);
  }

  if (type === 'syllabus' && (!cleaned || /^syllabus/i.test(cleaned))) {
    return `${subjectName} — Syllabus`.slice(0, 200);
  }
  if (hasOneShot && !isOneShotText(cleaned)) {
    return `${subjectName} — One Shot: ${titleCase(cleaned || type)}`.slice(0, 200);
  }
  if (cleaned.toLowerCase().includes(subjectName.toLowerCase())) {
    return cleaned.slice(0, 200);
  }
  return `${subjectName} — ${titleCase(cleaned || type)}`.slice(0, 200);
}

async function readJson(path, fallback) {
  if (!existsSync(path)) return fallback;
  return JSON.parse(await readFile(path, 'utf8'));
}

function normalizeUnitMap(units) {
  if (!units) return undefined;
  if (Array.isArray(units)) {
    return Object.fromEntries(units.map((u) => [String(u.unit), u.title]));
  }
  return units;
}

async function loadSubjectsAndSyllabus(rootDir, subjectsPath = join(rootDir, 'subjects.json')) {
  const subjects = {};
  const yearMeta = {};
  const dirEntries = await readdir(rootDir, { withFileTypes: true });
  const syllabusFiles = dirEntries
    .filter((entry) => entry.isFile() && /^syllabus-.*\.json$/i.test(entry.name))
    .map((entry) => join(rootDir, entry.name))
    .sort();

  for (const file of syllabusFiles) {
    const syllabus = await readJson(file, null);
    if (!syllabus?.semesters) continue;
    if (syllabus.year != null) {
      yearMeta[Number(syllabus.year)] = {
        syllabusVersion: syllabus.syllabusVersion,
        branches: syllabus.branches
      };
    }
    for (const [semKey, semData] of Object.entries(syllabus.semesters)) {
      const semester = Number(semKey);
      for (const item of semData.subjects || []) {
        if (!item?.code || !item?.name) continue;
        const code = String(item.code).trim().toUpperCase();
        const unitMap = normalizeUnitMap(item.units);
        subjects[code] = {
          name: item.name,
          code,
          branches: normalizeBranches(syllabus.branches, ['CSE']),
          semester,
          syllabusVersion: syllabus.syllabusVersion || '2024-25',
          ...(item.ltp ? { ltp: item.ltp } : {}),
          ...(item.category ? { category: item.category } : {}),
          ...(Array.isArray(item.aliases) && item.aliases.length ? { aliases: item.aliases } : {}),
          ...(unitMap ? { units: unitMap } : {})
        };
      }
    }
  }

  const overrides = await readJson(subjectsPath, {});
  for (const [key, override] of Object.entries(overrides)) {
    if (!override || typeof override !== 'object') continue;
    const codeKey = String(override.code || key).trim().toUpperCase();
    const existing = subjects[codeKey] || subjects[key];
    if (key !== codeKey && subjects[key]) {
      delete subjects[key];
    }
    const overrideUnits = normalizeUnitMap(override.units);
    subjects[codeKey] = {
      ...(existing || {}),
      ...override,
      code: codeKey,
      ...(overrideUnits ? { units: overrideUnits } : existing?.units ? { units: existing.units } : {})
    };
  }

  return { subjects, yearMeta };
}

function isTheorySubject(subject) {
  if (!subject?.code || !subject?.name) return false;
  if (Array.isArray(subject.units) ? subject.units.length > 0 : Boolean(subject.units && Object.keys(subject.units).length > 0)) {
    return true;
  }
  const ltp = String(subject.ltp || '').trim();
  if (!ltp) return true;
  return !ltp.startsWith('0-');
}

function buildStarterFolders(subjects, config = {}) {
  const folders = [];
  const educators = configuredEducators(config);

  const theorySubjects = Object.values(subjects)
    .filter(isTheorySubject)
    .sort((a, b) => Number(a.semester) - Number(b.semester) || a.code.localeCompare(b.code));

  for (const subject of theorySubjects) {
    const sem = Number(subject.semester);
    if (!Number.isInteger(sem) || sem < 1 || sem > 8) continue;
    const yearNum = Math.ceil(sem / 2);
    const yearLabel = YEAR_LABELS[yearNum];
    const subjectFolder = `${sanitizeFolderSegment(subject.name)} (${sanitizeFolderSegment(subject.code)})`;

    for (const educator of educators) {
      for (const unitDir of UNIT_FOLDERS) {
        folders.push(`Notes/${educator}/${yearLabel}/Sem ${sem}/${subjectFolder}/${unitDir}`);
        folders.push(`Handwritten/${educator}/${yearLabel}/Sem ${sem}/${subjectFolder}/${unitDir}`);
      }
    }
    folders.push(`PYQs/${yearLabel}/Sem ${sem}/${subjectFolder}`);
  }

  for (const yearLabel of Object.values(YEAR_LABELS)) {
    folders.push(`Syllabus/${yearLabel}`);
  }

  return folders;
}

async function walkPdfs(dir, currentMeta = {}) {
  const entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
  const hasMeta = entries.some((entry) => entry.isFile() && entry.name === '_meta.json');
  const folderMeta = hasMeta
    ? { ...currentMeta, ...(await readJson(join(dir, '_meta.json'), {})) }
    : currentMeta;

  const subdirs = [];
  const localFiles = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name.startsWith('~$')) continue;
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      subdirs.push(fullPath);
    } else if (entry.isFile() && /\.pdf$/i.test(entry.name)) {
      localFiles.push({ fullPath, meta: folderMeta });
    }
  }

  const nested = await Promise.all(subdirs.map((sub) => walkPdfs(sub, folderMeta)));
  return [...localFiles, ...nested.flat()];
}

async function inspectPdf(fullPath, relPosix) {
  if (relPosix.length > 200 || relPosix.includes('\\') || /[\r\n]/.test(relPosix) || relPosix.includes('..') || /^[A-Z]:/i.test(relPosix)) {
    throw new Error(`Invalid or >200-char relative PDF path: ${relPosix} (${relPosix.length} chars)`);
  }
  const info = await stat(fullPath);
  if (info.size < 1 || info.size > MAX_PDF_BYTES) {
    throw new Error(`PDF size must be 1 byte–25 MB: ${relPosix} (${info.size} bytes)`);
  }
  const bytes = await readFile(fullPath);
  if (bytes.subarray(0, 5).toString() !== '%PDF-') {
    throw new Error(`File does not have a valid %PDF- header: ${relPosix}`);
  }
  let pageCount;
  try {
    const pdf = await PDFDocument.load(bytes, { throwOnInvalidObject: true, updateMetadata: false });
    pageCount = pdf.getPageCount();
    if (pdf.isEncrypted || pageCount < 1 || pageCount > 2000) {
      throw new Error('Encrypted or invalid page count');
    }
  } catch {
    throw new Error(`PDF must be valid, unencrypted, and 1–2000 pages: ${relPosix}`);
  }
  const contentHash = createHash('sha256').update(bytes).digest('hex');
  return { size: bytes.length, pageCount, contentHash };
}

function buildEntry(relPosix, folderMeta, subjects, config, yearMeta = {}) {
  const parts = relPosix.split('/');
  const type = SECTION_MAP[parts[0]?.toLowerCase()];
  if (!type || parts.length < 3) {
    throw new Error(
      `Invalid folder layout for "${relPosix}". Expected:\n` +
        `  Notes/<Educator>/<Year>/<Sem N>/<Subject (CODE)>/Unit <1-5> | All Units | One Shot/<file>.pdf\n` +
        `  Handwritten/<Educator>/<Year>/<Sem N>/<Subject (CODE)>/Unit <1-5> | All Units | One Shot/<file>.pdf\n` +
        `  PYQs/<Year>/<Sem N>/<Subject (CODE)>/<file>.pdf\n` +
        `  Syllabus/<Year>/<file>.pdf`
    );
  }

  // Year-wise Syllabus: Syllabus/<Year>/<file>.pdf
  if (type === 'syllabus' && parseYear(parts[1]) !== null && parts.length === 3) {
    const year = parseYear(parts[1]);
    const fileName = parts[2];
    const fileOverride = folderMeta.overrides?.[fileName] || {};
    const filenameNoExt = fileName.replace(/\.pdf$/i, '');
    const cleaned = filenameNoExt
      .replace(/(?:^|[-_\s])v\d+$/i, '')
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const yearLabel = YEAR_LABELS[year];
    const yearConfig = yearMeta[year];
    const firstSem = (year - 1) * 2 + 1;
    const examSession = extractSession(filenameNoExt);
    const syllabusVersion =
      fileOverride.syllabusVersion ||
      folderMeta.syllabusVersion ||
      yearConfig?.syllabusVersion ||
      examSession ||
      config.defaultSyllabusVersion ||
      '2024-25';

    const title = String(
      fileOverride.title ||
        (!cleaned || /^syllabus/i.test(cleaned)
          ? `${yearLabel} B.Tech Syllabus`
          : cleaned.toLowerCase().includes('year')
            ? cleaned
            : `${yearLabel} — ${cleaned}`)
    ).trim().slice(0, 200);

    return {
      file: relPosix,
      title,
      type: 'syllabus',
      source: String(fileOverride.source || folderMeta.source || 'AKTU').trim().slice(0, 200),
      status: fileOverride.status || folderMeta.status || config.defaultStatus || 'published',
      subject: {
        name: `${yearLabel} B.Tech Syllabus`,
        code: `SYLLABUS-Y${year}`,
        branches: normalizeBranches(
          fileOverride.branches || folderMeta.branches || yearConfig?.branches,
          config.defaultBranches || ['CSE']
        ),
        semester: Number(fileOverride.semester || folderMeta.semester || firstSem),
        syllabusVersion: String(syllabusVersion).trim().slice(0, 200)
      }
    };
  }

  let idx = 1;
  let folderEducator;
  if (parseYear(parts[idx]) === null && parseSemester(parts[idx]) === null) {
    folderEducator = parts[idx];
    idx++;
  }

  const year = parseYear(parts[idx]);
  if (year !== null) idx++;

  let semester = parseSemester(parts[idx]);
  if (semester !== null) {
    if (year !== null) {
      const expectedMin = (year - 1) * 2 + 1;
      if (semester !== expectedMin && semester !== expectedMin + 1) {
        throw new Error(
          `Semester ${semester} does not belong to Year ${year} (expected Sem ${expectedMin} or Sem ${expectedMin + 1}) in "${relPosix}".`
        );
      }
    }
    idx++;
  } else if (type !== 'pyq' || year === null) {
    throw new Error(`Missing semester folder (e.g. "Sem 5") in "${relPosix}".`);
  }

  const subjectSegment = parts[idx];
  const rest = parts.slice(idx + 1);
  if (!subjectSegment || rest.length < 1) {
    throw new Error(`Missing subject folder or PDF filename in "${relPosix}".`);
  }

  const { subject, unitTitles } = parseSubjectFolder(subjectSegment, subjects, semester, config);
  if (year !== null) {
    const expectedMin = (year - 1) * 2 + 1;
    if (subject.semester !== expectedMin && subject.semester !== expectedMin + 1) {
      throw new Error(
        `Semester ${subject.semester} does not belong to Year ${year} (expected Sem ${expectedMin} or Sem ${expectedMin + 1}) in "${relPosix}".`
      );
    }
  }
  const unitFolder = rest.length > 1 ? parseUnitFolder(rest[0]) : null;
  const isOneShotFolder = isOneShotText(parts[0]) || (rest.length > 1 && isOneShotText(rest[0]));
  const fileName = rest[rest.length - 1];
  const fileOverride = folderMeta.overrides?.[fileName] || {};
  const filenameNoExt = fileName.replace(/\.pdf$/i, '');

  const unit =
    fileOverride.unit ??
    (type === 'notes' || type === 'handwritten' ? extractUnit(filenameNoExt) : undefined) ??
    unitFolder ??
    (isOneShotFolder ? 'ALL' : undefined);
  const examSession =
    fileOverride.examSession ?? (type === 'pyq' ? extractSession(filenameNoExt) : undefined);

  const overrideSource = fileOverride.source || folderMeta.source;
  const source =
    type === 'pyq' || type === 'syllabus'
      ? String(overrideSource || 'AKTU').trim().slice(0, 200)
      : resolveEducatorSource(folderEducator, overrideSource, parts[0], config, relPosix);

  const status = fileOverride.status || folderMeta.status || config.defaultStatus || 'published';
  const title = String(
    fileOverride.title ||
      buildTitle(subject.name, type, filenameNoExt, unit, examSession, unitTitles, isOneShotFolder)
  ).trim().slice(0, 200);

  const entry = {
    file: relPosix,
    title,
    type,
    source,
    status,
    subject
  };
  if (unit) entry.unit = String(unit).trim().slice(0, 200);
  if (examSession) entry.examSession = String(examSession).trim().slice(0, 200);
  return entry;
}

const SSH_OPTIONS = ['-o', 'UpdateHostKeys=no'];

function formatProcessOutput(stdout, stderr) {
  return [stderr, stdout]
    .map((chunk) => (chunk == null ? '' : chunk.toString('utf8').trim()))
    .filter(Boolean)
    .join('\n');
}

function buildSshArgs(sshTarget, remoteCmd, extraOptions = []) {
  return [...SSH_OPTIONS, ...extraOptions, sshTarget, remoteCmd];
}

function runCommand(cmd, args, { input, cwd } = {}) {
  const res = spawnSync(cmd, args, {
    cwd,
    input,
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    const details = formatProcessOutput(res.stdout, res.stderr);
    throw new Error(`${cmd} ${args.join(' ')} failed (exit ${res.status})${details ? `:\n${details}` : ''}`);
  }
  return res.stdout;
}

function chunkUploadItems(items) {
  const batches = [];
  let current = [];
  let currentBytes = 0;

  for (const item of items) {
    const size = item.size || 0;
    if (
      current.length > 0 &&
      (current.length >= TAR_BATCH_MAX_FILES || currentBytes + size > TAR_BATCH_MAX_BYTES)
    ) {
      batches.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(item);
    currentBytes += size;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

function uploadFilesViaTarSsh(sshTarget, notesDir, remoteNotesDir, uploadItems) {
  if (uploadItems.length === 0) return;
  const batches = chunkUploadItems(uploadItems);
  for (let i = 0; i < batches.length; i += 1) {
    const batch = batches[i];
    const pathsInput = `${batch.map((item) => item.relPosix).join('\0')}\0`;
    const tarRes = spawnSync('tar', ['--null', '-T', '-', '-czf', '-'], {
      cwd: notesDir,
      input: pathsInput,
      maxBuffer: 100 * 1024 * 1024
    });
    if (tarRes.error) throw tarRes.error;
    if (tarRes.status !== 0) {
      throw new Error(`tar failed on batch ${i + 1}: ${tarRes.stderr?.toString()}`);
    }
    const sshRes = spawnSync(
      'ssh',
      buildSshArgs(
        sshTarget,
        `{ mkdir -p ${posixQuote(remoteNotesDir)} && tar -xzf - -C ${posixQuote(remoteNotesDir)}; } 2>&1`
      ),
      { input: tarRes.stdout, maxBuffer: 20 * 1024 * 1024 }
    );
    if (sshRes.error) throw sshRes.error;
    if (sshRes.status !== 0) {
      const details = formatProcessOutput(sshRes.stdout, sshRes.stderr);
      throw new Error(`SSH upload failed on batch ${i + 1} (exit ${sshRes.status})${details ? `: ${details}` : ''}`);
    }
  }
}

function chunkManifestBatches(entries) {
  const batches = [];
  let current = [];
  let currentBytes = 4;

  for (const entry of entries) {
    const entryBytes = Buffer.byteLength(JSON.stringify(entry, null, 2), 'utf8') + 4;
    if (
      current.length > 0 &&
      (current.length >= BATCH_LIMIT || currentBytes + entryBytes > MANIFEST_BATCH_MAX_BYTES)
    ) {
      batches.push(current);
      current = [];
      currentBytes = 4;
    }
    current.push(entry);
    currentBytes += entryBytes;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

function importManifestBatchViaSsh(sshTarget, remoteAppDir, remoteManifestPath, jsonText) {
  const remoteDir = dirname(remoteManifestPath);
  const quotedManifest = posixQuote(remoteManifestPath);
  const steps = [
    `mkdir -p ${posixQuote(remoteDir)}`,
    `cat > ${quotedManifest}`,
    `cd ${remoteAppDir}`,
    `npm run import:materials -- ${quotedManifest} --dry-run`,
    `npm run import:materials -- ${quotedManifest}`
  ].join(' && ');
  process.stdout.write(runCommand('ssh', buildSshArgs(sshTarget, `{ ${steps}; } 2>&1`), { input: jsonText }));
}

function deleteRemoteFiles(sshTarget, remoteNotesDir, relPaths) {
  if (relPaths.length === 0) return;
  for (let i = 0; i < relPaths.length; i += DELETE_BATCH_LIMIT) {
    const slice = relPaths.slice(i, i + DELETE_BATCH_LIMIT);
    const targets = slice.map((rel) => posixQuote(`${remoteNotesDir}/${rel}`)).join(' ');
    runCommand('ssh', buildSshArgs(sshTarget, `{ rm -f -- ${targets}; } 2>&1`));
  }
}

async function initFolders(notesDir, subjects, config) {
  const starterFolders = buildStarterFolders(subjects, config);
  await mkdir(notesDir, { recursive: true });
  for (let i = 0; i < starterFolders.length; i += 32) {
    const batch = starterFolders.slice(i, i + 32);
    await Promise.all(batch.map((rel) => mkdir(join(notesDir, rel), { recursive: true })));
  }
  console.log(`Synced ${starterFolders.length} syllabus-aligned folders inside ${notesDir}`);
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const fullSync = args.includes('--full');
  const prune = args.includes('--prune');
  const shouldInit = args.includes('--init-folders');
  const doctor = args.includes('--doctor');

  const config = await readJson(CONFIG_PATH, null);
  if (!config) {
    throw new Error('Missing notes-sync/config.json.');
  }

  const notesDirArg = args.find((arg) => arg.startsWith('--dir='));
  const notesDir = notesDirArg ? resolve(notesDirArg.slice(6)) : resolveNotesDir(config);
  const { subjects, yearMeta } = await loadSubjectsAndSyllabus(ROOT, SUBJECTS_PATH);

  if (shouldInit) {
    await initFolders(notesDir, subjects, config);
    if (!dryRun && !fullSync && !prune && !doctor && args.every((a) => a === '--init-folders' || a.startsWith('--dir='))) {
      return;
    }
  }

  if (!existsSync(notesDir)) {
    throw new Error(
      `Local notes folder not found: ${notesDir}\nRun: node notes-sync/commands.mjs init`
    );
  }

  await mkdir(dirname(MANIFEST_PATH), { recursive: true });

  const previousState = await readJson(STATE_PATH, { files: {} });
  const discovered = await walkPdfs(notesDir);

  const currentFiles = {};
  const fullManifest = [];
  const toUpload = [];
  const unchanged = [];
  const validationErrors = [];

  for (const { fullPath, meta } of discovered) {
    const relPosix = relative(notesDir, fullPath).split('\\').join('/');
    try {
      const pdfMeta = await inspectPdf(fullPath, relPosix);
      const entry = buildEntry(relPosix, meta, subjects, config, yearMeta);
      const signature = createHash('sha256')
        .update(JSON.stringify({ entry, contentHash: pdfMeta.contentHash }))
        .digest('hex');

      fullManifest.push(entry);
      currentFiles[relPosix] = {
        contentHash: pdfMeta.contentHash,
        signature,
        entry
      };

      const prev = previousState.files?.[relPosix];
      if (fullSync || !prev) {
        toUpload.push({ relPosix, kind: 'ADD', entry, size: pdfMeta.size, fileChanged: true });
      } else if (prev.signature !== signature) {
        toUpload.push({
          relPosix,
          kind: 'UPDATE',
          entry,
          size: pdfMeta.size,
          fileChanged: prev.contentHash !== pdfMeta.contentHash
        });
      } else {
        unchanged.push(relPosix);
      }
    } catch (error) {
      validationErrors.push({ relPosix, message: error instanceof Error ? error.message : String(error) });
    }
  }

  if (validationErrors.length > 0) {
    console.error(`\nFound ${validationErrors.length} PDF validation error(s):`);
    for (const err of validationErrors) {
      console.error(`  [ERROR] ${err.relPosix}: ${err.message}`);
    }
    throw new Error(`Fix the ${validationErrors.length} PDF error(s) listed above before uploading.`);
  }

  const missingLocally = [];
  for (const [relPosix, prev] of Object.entries(previousState.files || {})) {
    if (!currentFiles[relPosix]) {
      missingLocally.push({
        relPosix,
        prev,
        entry: { ...prev.entry, status: 'archived' }
      });
    }
  }

  const toArchive = prune ? missingLocally : [];
  const keptRemoteOnly = prune ? [] : missingLocally;

  await writeFile(MANIFEST_PATH, `${JSON.stringify(fullManifest, null, 2)}\n`, 'utf8');

  console.log(`Scanned ${fullManifest.length} local PDF(s) in ${notesDir}`);
  console.log(`Manifest written to ${relative(process.cwd(), MANIFEST_PATH) || MANIFEST_PATH}`);
  console.log(
    `Changes: +${toUpload.filter((x) => x.kind === 'ADD').length} add, ~${toUpload.filter((x) => x.kind === 'UPDATE').length} update, -${toArchive.length} archive/remove, =${unchanged.length} unchanged${keptRemoteOnly.length ? `, ${keptRemoteOnly.length} kept on Render` : ''}.`
  );

  for (const item of toUpload) {
    console.log(
      `  [${item.kind}] ${item.relPosix} -> "${item.entry.title}" | ${item.entry.source} | ${item.entry.subject.code}${item.entry.unit ? ` | Unit ${item.entry.unit}` : ''}`
    );
  }
  for (const item of keptRemoteOnly) {
    console.log(`  [KEEP ON RENDER] ${item.relPosix} (missing locally; pass --prune to archive & delete from Render)`);
  }
  for (const item of toArchive) {
    console.log(`  [ARCHIVE+DELETE] ${item.relPosix}`);
  }

  if (doctor) {
    console.log(`\nCatalog loaded: ${Object.keys(subjects).length} subject codes across ${Object.keys(yearMeta).length} year JSON files.`);
    if (!config.sshTarget || config.sshTarget.includes('REPLACE_WITH')) {
      throw new Error('Set "sshTarget" in notes-sync/config.json to your Render Connect -> SSH USER@HOST.');
    }
    runCommand('ssh', buildSshArgs(config.sshTarget, 'echo ok', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10']));
    console.log(`SSH connection OK: ${config.sshTarget}`);
    return;
  }

  if (dryRun) {
    console.log('\nDry-run complete. No files uploaded and no database records changed.');
    return;
  }

  if (!config.sshTarget || config.sshTarget.includes('REPLACE_WITH')) {
    throw new Error('Set "sshTarget" in notes-sync/config.json to your Render Connect -> SSH USER@HOST first.');
  }

  if (toUpload.length === 0 && toArchive.length === 0) {
    console.log('\nNothing to upload or delete on Render.');
    return;
  }

  const filesToStream = toUpload
    .filter((item) => item.fileChanged || fullSync)
    .map((item) => ({ relPosix: item.relPosix, size: item.size }));
  if (filesToStream.length > 0) {
    console.log(`\nUploading ${filesToStream.length} PDF(s) to ${config.sshTarget}:${config.remoteNotesDir}...`);
    uploadFilesViaTarSsh(config.sshTarget, notesDir, config.remoteNotesDir, filesToStream);
  }

  const deltaManifest = [...toUpload.map((item) => item.entry), ...toArchive.map((item) => item.entry)];
  const manifestBatches = chunkManifestBatches(deltaManifest);
  for (let i = 0; i < manifestBatches.length; i += 1) {
    const batch = manifestBatches[i];
    console.log(`\nImporting manifest batch ${i + 1}/${manifestBatches.length} (${batch.length} entries)...`);
    importManifestBatchViaSsh(
      config.sshTarget,
      config.remoteAppDir || '~/project/src',
      config.remoteManifestPath,
      `${JSON.stringify(batch, null, 2)}\n`
    );
  }

  if (toArchive.length > 0) {
    const deletedPaths = toArchive.map((item) => item.relPosix);
    console.log(`\nRemoving ${deletedPaths.length} archived PDF(s) from Render disk...`);
    deleteRemoteFiles(config.sshTarget, config.remoteNotesDir, deletedPaths);
  }

  const nextStateFiles = { ...currentFiles };
  for (const item of keptRemoteOnly) {
    nextStateFiles[item.relPosix] = item.prev;
  }

  await writeFile(
    STATE_PATH,
    `${JSON.stringify({ lastSyncedAt: new Date().toISOString(), files: nextStateFiles }, null, 2)}\n`,
    'utf8'
  );
  console.log('\nSync complete! Render disk and MongoDB catalogue are up to date.');
}

export {
  MAX_PDF_BYTES,
  buildEntry,
  buildStarterFolders,
  buildTitle,
  chunkManifestBatches,
  chunkUploadItems,
  loadSubjectsAndSyllabus,
  parseSubjectFolder,
  readJson,
  resolveNotesDir,
  sanitizeFolderSegment,
  walkPdfs
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\nSync failed: ${err.message}`);
    process.exitCode = 1;
  });
}
