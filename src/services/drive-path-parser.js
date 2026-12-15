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

/**
 * Loads canonical AKTU syllabus JSON files and subject overrides synchronously.
 */
export function loadCurriculumCatalog(curriculumDir = DEFAULT_CURRICULUM_DIR) {
  const subjects = {};
  const yearMeta = {};
  if (existsSync(curriculumDir)) {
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
          subjects[code] = {
            name: item.name,
            code,
            programme: syllabus.programme || 'B.Tech',
            branches: normalizeBranches(syllabus.branches, ['CSE']),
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
        subjects[codeKey] = {
          ...(existing || {}),
          ...override,
          code: codeKey,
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
  return { subjects, yearMeta };
}

function matchesSubjectEntry(item, { rawName, rawCode, trimmed }) {
  const rawNameLower = rawName.toLowerCase();
  const trimmedLower = trimmed.toLowerCase();
  const codeCandidates = [rawCode, trimmed].filter(Boolean).map(normalizeCodeKey);

  if (item.code && codeCandidates.includes(normalizeCodeKey(item.code))) return true;

  // Explicit subject codes must never be hijacked by another course's name or word alias across semesters.
  if (rawCode) {
    const legacyCodes = CANONICAL_LEGACY_ALIASES[String(item.code || '').toUpperCase()] || [];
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

const CANONICAL_LEGACY_ALIASES = {
  AAS101E: ['BAS101'],
  AAS102D: ['BAS102'],
  AAS103D: ['BAS103'],
  AAC101: ['BAS104'],
  AAS105: ['BAS105'],
  ACS101: ['BCS101', 'BCS201'],
  AEC101A: ['BEC101'],
  AEE101A: ['BEE101'],
  AME101A: ['BME101'],
  AAS201E: ['BAS201'],
  AAS202D: ['BAS202'],
  AAS203D: ['BAS203'],
  AAC201: ['BAS204'],
  AAS205: ['BAS205'],
  AEC201A: ['BEC201'],
  AEE201A: ['BEE201'],
  AME201A: ['BME201'],
  BCAI501: ['KOT063', 'KDS071'],
  BCAM051: ['KCS713', 'KOE081'],
  BCS051: ['KIT051'],
  BCS053: ['KCS053'],
  BCS056: ['KCS056'],
  BCS057: ['KCS062'],
  BCS058: ['KOE093'],
  BCS502: ['KCS052', 'KCS602'],
  BCS061: ['KCS061'],
  BCS062: ['KCS057'],
  BCS063: ['KIT061'],
  BCS064: ['KCS064', 'ECS077'],
  BCS601: ['KCS601'],
  BCS602: ['KCS502'],
  BCS070: ['KOT501'],
  BCS072: ['KCS074'],
  BCS073: ['KCS075'],
  BCS701: ['KDS071'],
  BAI701: ['KDS078'],
  BOE303: ['KOE032'],
  BOE304: ['KOE033'],
  BOE305: ['KOE034'],
  BOE306: ['KOE035'],
  BOE308: ['KOE037'],
  BOE309: ['KOE038'],
  BOE310: ['KOE039'],
  BOE403: ['KOE042'],
  BOE404: ['KOE043'],
  BOE405: ['KOE044'],
  BOE406: ['KOE045'],
  BOE408: ['KOE047'],
  BOE409: ['KOE048'],
  BOE410: ['KOE049'],
  BOE068: ['KOE068'],
  BOE076: ['KOE076']
};

const SUBJECT_EXTRA_META = {
  BAI701: { shortName: 'DL', aliases: ['DL'], category: 'Core', branches: ['CSE', 'CSE-AIML'], syllabusVersion: '2025-26' },
  BCAI051: { shortName: 'MFAIML', aliases: ['MFAIML'], branches: ['CSE-AIML'], strictBranches: true, syllabusVersion: '2024-25' },
  BCAI052: { shortName: 'NLP', aliases: ['NLP'], category: 'Departmental Elective', branches: ['CSE-AIML'], strictBranches: true, syllabusVersion: '2024-25' },
  BCDS051: { shortName: 'BIA', aliases: ['BIA'], branches: ['CSE-DS'], strictBranches: true, syllabusVersion: '2024-25' },
  BCDS501: { shortName: 'IDAV', aliases: ['IDAV'], branches: ['CSE-DS'], strictBranches: true, syllabusVersion: '2024-25' },
  BCAI601: { shortName: 'MLT', aliases: ['MLT'], category: 'Core', branches: ['CSE-AIML'], strictBranches: true, syllabusVersion: '2024-25' },
  BCDS601: { shortName: 'BDA', aliases: ['BDA'], category: 'Core', branches: ['CSE-DS'], strictBranches: true, syllabusVersion: '2024-25' },
  BCAI061: { shortName: 'CFA', aliases: ['CFA'], category: 'Departmental Elective', branches: ['CSE-AIML'], strictBranches: true, syllabusVersion: '2024-25' },
  BCAM061: { shortName: 'SMA', aliases: ['SMA'], category: 'Departmental Elective', branches: ['CSE-AIML'], strictBranches: true, syllabusVersion: '2024-25' },
  BCAM062: { shortName: 'SPA', aliases: ['SPA'], category: 'Departmental Elective', branches: ['CSE-AIML'], strictBranches: true, syllabusVersion: '2024-25' },
  BCDS061: { shortName: 'IA', aliases: ['IA'], category: 'Departmental Elective', branches: ['CSE-DS'], strictBranches: true, syllabusVersion: '2024-25' },
  BAI071: { shortName: 'BAD', aliases: ['BAD'], category: 'Departmental Elective', branches: ['CSE-AIML'], strictBranches: true, syllabusVersion: '2025-26' }
};

const EXTRA_CANONICAL_SUBJECTS = [
  // Sem 3 Open Electives & discontinued legacy
  { code: 'BOE301', name: 'Electric and Hybrid Vehicles', shortName: 'EHV', aliases: ['EHV'], semester: 3, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE302', name: 'Automation and Robotics', shortName: 'AR', aliases: ['AR'], semester: 3, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE303', name: 'Material Science', shortName: 'MS', aliases: ['MS'], semester: 3, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE304', name: 'Energy Science and Engineering', shortName: 'ESE', aliases: ['ESE'], semester: 3, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE305', name: 'Sensor and Instrumentation', shortName: 'SI', aliases: ['SI'], semester: 3, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE306', name: 'Basic Data Structures and Algorithms', shortName: 'BDSA', aliases: ['BDSA'], semester: 3, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE307', name: 'Basics of Database Management Systems', shortName: 'BDBMS', aliases: ['BDBMS'], semester: 3, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE308', name: 'Analog Electronics Circuits', shortName: 'AEC', aliases: ['AEC'], semester: 3, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE309', name: 'Electronics Engineering', shortName: 'EE', semester: 3, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE310', name: 'Digital Electronics', shortName: 'DE', aliases: ['DE'], semester: 3, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE312H', name: 'Laser System and Applications', shortName: 'LSA', aliases: ['LSA'], semester: 3, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE313', name: 'Food Science and Nutrition', shortName: 'FSN', aliases: ['FSN'], semester: 3, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE314', name: 'Building Science and Engineering', shortName: 'BSE', aliases: ['BSE'], semester: 3, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'KOE031', name: 'Engineering Mechanics', shortName: 'EM', aliases: ['EM'], semester: 3, category: 'Open Elective', syllabusVersion: '2022-23', branches: ['CSE'] },
  { code: 'KOE036', name: 'Introduction to Soft Computing', shortName: 'ISC', aliases: ['ISC'], semester: 3, category: 'Open Elective', syllabusVersion: '2022-23', branches: ['CSE'] },

  // Sem 4 Open Electives & discontinued legacy
  { code: 'BOE401', name: 'Electric and Hybrid Vehicles', shortName: 'EHV', aliases: ['EHV'], semester: 4, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE402', name: 'Automation and Robotics', shortName: 'AR', aliases: ['AR'], semester: 4, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE403', name: 'Material Science', shortName: 'MS', aliases: ['MS'], semester: 4, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE404', name: 'Energy Science and Engineering', shortName: 'ESE', aliases: ['ESE'], semester: 4, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE405', name: 'Sensor and Instrumentation', shortName: 'SI', aliases: ['SI'], semester: 4, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE406', name: 'Basic Data Structures and Algorithms', shortName: 'BDSA', aliases: ['BDSA'], semester: 4, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE407', name: 'Basics of Database Management Systems', shortName: 'BDBMS', aliases: ['BDBMS'], semester: 4, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE408', name: 'Analog Electronics Circuits', shortName: 'AEC', aliases: ['AEC'], semester: 4, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE409', name: 'Electronics Engineering', shortName: 'EE', semester: 4, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE410', name: 'Digital Electronics', shortName: 'DE', aliases: ['DE'], semester: 4, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE411', name: 'Polymer Science and Technology', shortName: 'PST', aliases: ['PST'], semester: 4, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE412', name: 'Laser System and Applications', shortName: 'LSA', aliases: ['LSA'], semester: 4, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE413', name: 'Food Science and Nutrition', shortName: 'FSN', aliases: ['FSN'], semester: 4, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'BOE414', name: 'Building Science and Engineering', shortName: 'BSE', aliases: ['BSE'], semester: 4, category: 'Open Elective', syllabusVersion: '2023-24', branches: ['CSE'] },
  { code: 'KOE041', name: 'Engineering Mechanics', shortName: 'EM', aliases: ['EM'], semester: 4, category: 'Open Elective', syllabusVersion: '2022-23', branches: ['CSE'] },
  { code: 'KOE046', name: 'Introduction to Soft Computing', shortName: 'ISC', aliases: ['ISC'], semester: 4, category: 'Open Elective', syllabusVersion: '2022-23', branches: ['CSE'] },

  // Sem 5 branch-allied & discontinued legacy
  { code: 'BCAI051', name: 'Mathematical Foundation AI ML and Data Science', shortName: 'MFAIML', aliases: ['MFAIML'], semester: 5, syllabusVersion: '2024-25', branches: ['CSE-AIML'], strictBranches: true },
  { code: 'BCAI052', name: 'Natural Language Processing', shortName: 'NLP', aliases: ['NLP'], semester: 5, category: 'Departmental Elective', syllabusVersion: '2024-25', branches: ['CSE-AIML'] },
  { code: 'BCDS051', name: 'Business Intelligence and Analytics', shortName: 'BIA', aliases: ['BIA'], semester: 5, syllabusVersion: '2024-25', branches: ['CSE-DS'], strictBranches: true },
  { code: 'BCDS501', name: 'Introduction to Data Analytics and Visualization', shortName: 'IDAV', aliases: ['IDAV'], semester: 5, syllabusVersion: '2024-25', branches: ['CSE-DS'], strictBranches: true },
  { code: 'KOT051', name: 'Sensors Actuators and Signal Processing', shortName: 'SASP', aliases: ['SASP'], semester: 5, syllabusVersion: '2022-23', branches: ['CSE'] },
  { code: 'KOT052', name: 'Programming Interfacing with Microcontrollers', shortName: 'PIM', aliases: ['PIM'], semester: 5, syllabusVersion: '2022-23', branches: ['CSE'] },
  { code: 'KOT053', name: 'Wearable Computing Mixed Reality and Internet of Everything', shortName: 'WCMRIE', aliases: ['WCMRIE'], semester: 5, syllabusVersion: '2022-23', branches: ['CSE'] },
  { code: 'KOT054', name: 'Privacy and Security in IoT', shortName: 'PSIOT', aliases: ['PSIOT'], semester: 5, syllabusVersion: '2022-23', branches: ['CSE'] },
  { code: 'KOT055', name: 'Embedded Systems and Real Time Operating System', shortName: 'ESRTOS', aliases: ['ESRTOS'], semester: 5, syllabusVersion: '2022-23', branches: ['CSE'] },

  // Sem 6 Open Electives, branch-allied & discontinued legacy
  { code: 'BCAI061', name: 'Cyber Forensic Analytics', shortName: 'CFA', aliases: ['CFA'], semester: 6, category: 'Departmental Elective', syllabusVersion: '2024-25', branches: ['CSE-AIML'] },
  { code: 'BCAI601', name: 'Machine Learning Techniques', shortName: 'MLT', aliases: ['MLT'], semester: 6, category: 'Core', syllabusVersion: '2024-25', branches: ['CSE-AIML'] },
  { code: 'BCAM061', name: 'Social Media Analytics', shortName: 'SMA', aliases: ['SMA'], semester: 6, category: 'Departmental Elective', syllabusVersion: '2024-25', branches: ['CSE-AIML'] },
  { code: 'BCAM062', name: 'Stream Processing and Analytics', shortName: 'SPA', aliases: ['SPA'], semester: 6, category: 'Departmental Elective', syllabusVersion: '2024-25', branches: ['CSE-AIML'] },
  { code: 'BCDS061', name: 'Image Analytics', shortName: 'IA', aliases: ['IA'], semester: 6, category: 'Departmental Elective', syllabusVersion: '2024-25', branches: ['CSE-DS'] },
  { code: 'BCDS601', name: 'Big Data and Analytics', shortName: 'BDA', aliases: ['BDA'], semester: 6, category: 'Core', syllabusVersion: '2024-25', branches: ['CSE-DS'] },
  { code: 'BOE060', name: 'Idea to Business Model', shortName: 'ITBM', aliases: ['ITBM'], semester: 6, category: 'Open Elective', syllabusVersion: '2024-25', branches: ['CSE'] },
  { code: 'BOE061', name: 'Real Time Systems', shortName: 'RTS', aliases: ['RTS'], semester: 6, category: 'Open Elective', syllabusVersion: '2024-25', branches: ['CSE'] },
  { code: 'BOE062', name: 'Embedded System', shortName: 'ES', aliases: ['ES'], semester: 6, category: 'Open Elective', syllabusVersion: '2024-25', branches: ['CSE'] },
  { code: 'BOE063', name: 'Introduction to MEMS', shortName: 'MEMS', aliases: ['MEMS'], semester: 6, category: 'Open Elective', syllabusVersion: '2024-25', branches: ['CSE'] },
  { code: 'BOE064', name: 'Object Oriented Programming', shortName: 'OOP', aliases: ['OOP'], semester: 6, category: 'Open Elective', syllabusVersion: '2024-25', branches: ['CSE'] },
  { code: 'BOE065', name: 'Computer Based Numerical Techniques', shortName: 'CBNT', aliases: ['CBNT'], semester: 6, category: 'Open Elective', syllabusVersion: '2024-25', branches: ['CSE'] },
  { code: 'BOE066', name: 'GIS and Remote Sensing', shortName: 'GIS', aliases: ['GIS'], semester: 6, category: 'Open Elective', syllabusVersion: '2024-25', branches: ['CSE'] },
  { code: 'BOE069', name: 'Understanding the Human Being Comprehensively', shortName: 'UHB', aliases: ['UHB'], semester: 6, category: 'Open Elective', syllabusVersion: '2024-25', branches: ['CSE'] },
  { code: 'KOT601', name: 'IoT Architecture and Protocols', shortName: 'IOTAP', aliases: ['IOTAP'], semester: 6, syllabusVersion: '2022-23', branches: ['CSE'] },

  // Sem 7 Open Electives & branch-allied
  { code: 'BAI071', name: 'Blockchain Architecture and Design', shortName: 'BAD', aliases: ['BAD'], semester: 7, category: 'Departmental Elective', syllabusVersion: '2025-26', branches: ['CSE-AIML'] },
  { code: 'BAI701', name: 'Deep Learning', shortName: 'DL', aliases: ['DL'], semester: 7, category: 'Core', syllabusVersion: '2025-26', branches: ['CSE', 'CSE-AIML'] },
  { code: 'BOE071', name: 'Filter Design', shortName: 'FD', aliases: ['FD'], semester: 7, category: 'Open Elective', syllabusVersion: '2025-26', branches: ['CSE'] },
  { code: 'BOE072', name: 'Bioeconomics', shortName: 'BIOECO', aliases: ['BIOECO'], semester: 7, category: 'Open Elective', syllabusVersion: '2025-26', branches: ['CSE'] },
  { code: 'BOE073', name: 'Machine Learning', shortName: 'ML', aliases: ['ML'], semester: 7, category: 'Open Elective', syllabusVersion: '2025-26', branches: ['CSE'] },
  { code: 'BOE074', name: 'Renewable Energy Resources', shortName: 'RER', aliases: ['RER'], semester: 7, category: 'Open Elective', syllabusVersion: '2025-26', branches: ['CSE'] },
  { code: 'BOE075', name: 'Operations Research', shortName: 'OR', aliases: ['OR'], semester: 7, category: 'Open Elective', syllabusVersion: '2025-26', branches: ['CSE'] },
  { code: 'BOE076', name: 'Vision for Human Society', shortName: 'VHS', aliases: ['VHS'], semester: 7, category: 'Open Elective', syllabusVersion: '2025-26', branches: ['CSE'] },
  { code: 'BOE077', name: 'Design Thinking', shortName: 'DT', aliases: ['DT'], semester: 7, category: 'Open Elective', syllabusVersion: '2025-26', branches: ['CSE'] },
  { code: 'BOE078', name: 'Soil and Water Conservation Engineering', shortName: 'SWCE', aliases: ['SWCE'], semester: 7, category: 'Open Elective', syllabusVersion: '2025-26', branches: ['CSE'] },
  { code: 'BOE079', name: 'Introduction to Womens and Gender Studies', shortName: 'WGS', aliases: ['WGS'], semester: 7, category: 'Open Elective', syllabusVersion: '2025-26', branches: ['CSE'] },

  // Sem 8 discontinued legacy
  { code: 'KCS072', name: 'Real Time Systems', shortName: 'RTS', aliases: ['RTS'], semester: 8, syllabusVersion: '2022-23', branches: ['CSE'] }
];

function defaultSyllabusVersionForSemester(semester, fallback = '2024-25') {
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

  const entries = [...Object.values(subjects), ...EXTRA_CANONICAL_SUBJECTS];
  const directCandidate =
    (rawCode && (subjects[rawCode] || subjects[normalizedRawCode] || EXTRA_CANONICAL_SUBJECTS.find(e => e.code === rawCode || normalizeCodeKey(e.code) === normalizedRawCode))) ||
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

  const lookup =
    directMatch ||
    exactCodeMatch ||
    entries.find(
      (item) => Number(item.semester) === Number(semester) && matchesSubjectEntry(item, { rawName, rawCode, trimmed })
    ) ||
    entries.find((item) => matchesSubjectEntry(item, { rawName, rawCode, trimmed }));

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

  const extraMeta = SUBJECT_EXTRA_META[code] || {};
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

  const isDiscontinuedLegacy = DISCONTINUED_LEGACY_CODE_RE.test(code);
  const category = inferCategory(code, lookup?.category || extraMeta.category);
  const resolvedShortName = String(lookup?.shortName || extraMeta.shortName || '').trim().toUpperCase();
  const mergedAliases = [...new Set([
    ...(Array.isArray(lookup?.aliases) ? lookup.aliases : []),
    ...(Array.isArray(extraMeta.aliases) ? extraMeta.aliases : []),
    ...(CANONICAL_LEGACY_ALIASES[code] || [])
  ].map(a => String(a || '').trim()).filter(Boolean))];

  const resolvedSyllabusVersion = isDiscontinuedLegacy
    ? '2022-23'
    : String(
        lookup?.syllabusVersion ||
        extraMeta.syllabusVersion ||
        defaultSyllabusVersionForSemester(resolvedSemester, defaults.syllabusVersion || '2024-25')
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
    /(?:^|[^a-z0-9])(?:numericals|important[\s_-]*questions?|formulas?)(?:$|[^a-z0-9])/i.test(raw)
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
  const { subjects, yearMeta } = catalog;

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
    explicitBranch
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
