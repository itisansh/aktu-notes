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

export const STATIC_SUBJECT_SHORT_NAMES: Readonly<Record<string, string>> = {
  // Sem 1 (2026-27)
  AAS101E: 'QPA',
  AAS102D: 'ACSS',
  AAS103D: 'CLA',
  AEE101A: 'BEE',
  AEC101A: 'ECE',
  ACS101: 'PL',
  AAS104: 'IKS',
  AAS105: 'PCTW',
  AAI101: 'AIPE',
  AME101A: 'FME',
  AAS151: 'APLAB',
  AAS152D: 'ACLAB',
  AEE151A: 'BEELAB',
  AEC151A: 'ECELAB',
  ACE151E: 'CAED',
  AID151: 'IDT',
  AAS153: 'LANGLAB',
  AAC101: 'EVS',
  AGP151: 'GP',

  // Sem 2 (2026-27)
  AAS201E: 'QPA',
  AAS202D: 'ACSS',
  AAS203D: 'NM',
  AEE201A: 'BEE',
  AEC201A: 'ECE',
  ACS201: 'EDS',
  AAS204: 'IKS',
  AAS205: 'PCTW',
  AAI201: 'AIPE',
  AME201A: 'FME',
  AAS251: 'APLAB',
  AAS252D: 'ACLAB',
  AEE251A: 'BEELAB',
  AEC251A: 'ECELAB',
  ACE251E: 'CAED',
  AID251: 'IDT',
  AAS253: 'LANGLAB',
  AAC201: 'EVS',
  AGP251: 'GP',

  // Sem 3 (2023-24)
  BAS303: 'MATH4',
  BVE301: 'UHV',
  BAS301: 'TC',
  BCS301: 'DS',
  BCS302: 'COA',
  BCS303: 'DSTL',
  BCS351: 'DSLAB',
  BCS352: 'COALAB',
  BCS353: 'WDW',
  BCC301: 'CS',
  BCC302: 'PYTHON',
  BCC351: 'MINIPROJ',
  BOE301: 'EHV',
  BOE302: 'AR',
  BOE303: 'MS',
  BOE304: 'ESE',
  BOE305: 'SI',
  BOE306: 'BDSA',
  BOE307: 'BDBMS',
  BOE308: 'AEC',
  BOE309: 'EE',
  BOE310: 'DE',
  BOE312H: 'LSA',
  BOE313: 'FSN',
  BOE314: 'BSE',

  // Sem 4 (2023-24)
  BAS403: 'MATH4',
  BAS401: 'TC',
  BVE401: 'UHV',
  BCS401: 'OS',
  BCS402: 'TAFL',
  BCS403: 'OOPJ',
  BCS451: 'OSLAB',
  BCS452: 'OOPJLAB',
  BCS453: 'CSW',
  BCC402: 'PYTHON',
  BCC401: 'CS',
  BVE451: 'YOGA',
  BVE452: 'NSS',
  BOE401: 'EHV',
  BOE402: 'AR',
  BOE403: 'MS',
  BOE404: 'ESE',
  BOE405: 'SI',
  BOE406: 'BDSA',
  BOE407: 'BDBMS',
  BOE408: 'AEC',
  BOE409: 'EE',
  BOE410: 'DE',
  BOE411: 'PST',
  BOE412: 'LSA',
  BOE413: 'FSN',
  BOE414: 'BSE',

  // Sem 5 (2024-25)
  BCS501: 'DBMS',
  BCS502: 'WT',
  BCS503: 'DAA',
  BCS051: 'SC',
  BCS052: 'DA',
  BCS053: 'CG',
  BCS054: 'OOSD',
  BCS055: 'MLT',
  BCS056: 'ASC',
  BCS057: 'IP',
  BCS058: 'DWDM',
  BCS551: 'DBMSLAB',
  BCS552: 'WTLAB',
  BCS553: 'DAALAB',
  BCS554: 'MINIPROJ',
  BNC501: 'COI',
  BNC502: 'EITK',
  BCAM051: 'CC',
  BCAI501: 'AI',
  BCAI051: 'MFAIML',
  BCAI052: 'NLP',
  BCDS051: 'BIA',
  BCDS501: 'IDAV',

  // Sem 6 (2024-25)
  BCS601: 'SE',
  BCS602: 'CD',
  BCS603: 'CN',
  BCS061: 'BD',
  BCS062: 'ARVR',
  BCS063: 'BAD',
  BCS064: 'DC',
  BOE060: 'ITBM',
  BOE061: 'RTS',
  BOE062: 'ES',
  BOE063: 'MEMS',
  BOE064: 'OOP',
  BOE065: 'CBNT',
  BOE066: 'GIS',
  BOE067: 'BDBMS',
  BOE068: 'SPM',
  BOE069: 'UHB',
  BCS651: 'SELAB',
  BCS652: 'CDLAB',
  BCS653: 'CNLAB',
  BNC601: 'COI',
  BNC602: 'EITK',
  BCAI061: 'CFA',
  BCAI601: 'MLT',
  BCAM061: 'SMA',
  BCAM062: 'SPA',
  BCDS061: 'IA',
  BCDS601: 'BDA',

  // Sem 7 (2025-26)
  BCS701: 'AI',
  BCS070: 'IOT',
  BCS071: 'CC',
  BCS072: 'CNS',
  BCS073: 'DDA',
  BCS751: 'AILAB',
  BCS752: 'MINIPROJ',
  BCS753: 'PROJ1',
  BCS754: 'STARTUP',
  BAI071: 'BAD',
  BAI701: 'DL',
  BOE071: 'FD',
  BOE072: 'BIOECO',
  BOE073: 'ML',
  BOE074: 'RER',
  BOE075: 'OR',
  BOE076: 'VHS',
  BOE077: 'DT',
  BOE078: 'SWCE',
  BOE079: 'WGS',

  // Sem 8 (2025-26)
  BCS851: 'PROJ2'
};

const EXTRA_STATIC_SUBJECTS: readonly StaticCatalogEntry[] = [
  // Sem 3 Open Electives
  { code: 'BOE301', name: 'Electric and Hybrid Vehicles', shortName: 'EHV', semester: 3, syllabusVersion: '2023-24', aliases: ['EHV'] },
  { code: 'BOE302', name: 'Automation and Robotics', shortName: 'AR', semester: 3, syllabusVersion: '2023-24', aliases: ['AR'] },
  { code: 'BOE303', name: 'Material Science', shortName: 'MS', semester: 3, syllabusVersion: '2023-24', aliases: ['MS', 'KOE032'] },
  { code: 'BOE304', name: 'Energy Science and Engineering', shortName: 'ESE', semester: 3, syllabusVersion: '2023-24', aliases: ['ESE', 'KOE033'] },
  { code: 'BOE305', name: 'Sensor and Instrumentation', shortName: 'SI', semester: 3, syllabusVersion: '2023-24', aliases: ['SI', 'KOE034'] },
  { code: 'BOE306', name: 'Basic Data Structures and Algorithms', shortName: 'BDSA', semester: 3, syllabusVersion: '2023-24', aliases: ['BDSA', 'KOE035'] },
  { code: 'BOE307', name: 'Basics of Database Management Systems', shortName: 'BDBMS', semester: 3, syllabusVersion: '2023-24', aliases: ['BDBMS'] },
  { code: 'BOE308', name: 'Analog Electronics Circuits', shortName: 'AEC', semester: 3, syllabusVersion: '2023-24', aliases: ['AEC', 'KOE037'] },
  { code: 'BOE309', name: 'Electronics Engineering', shortName: 'EE', semester: 3, syllabusVersion: '2023-24', aliases: ['EE', 'KOE038'] },
  { code: 'BOE310', name: 'Digital Electronics', shortName: 'DE', semester: 3, syllabusVersion: '2023-24', aliases: ['DE', 'KOE039'] },
  { code: 'BOE312H', name: 'Laser System and Applications', shortName: 'LSA', semester: 3, syllabusVersion: '2023-24', aliases: ['LSA'] },
  { code: 'BOE313', name: 'Food Science and Nutrition', shortName: 'FSN', semester: 3, syllabusVersion: '2023-24', aliases: ['FSN'] },
  { code: 'BOE314', name: 'Building Science and Engineering', shortName: 'BSE', semester: 3, syllabusVersion: '2023-24', aliases: ['BSE'] },

  // Sem 4 Open Electives
  { code: 'BOE401', name: 'Electric and Hybrid Vehicles', shortName: 'EHV', semester: 4, syllabusVersion: '2023-24', aliases: ['EHV'] },
  { code: 'BOE402', name: 'Automation and Robotics', shortName: 'AR', semester: 4, syllabusVersion: '2023-24', aliases: ['AR'] },
  { code: 'BOE403', name: 'Material Science', shortName: 'MS', semester: 4, syllabusVersion: '2023-24', aliases: ['MS', 'KOE042'] },
  { code: 'BOE404', name: 'Energy Science and Engineering', shortName: 'ESE', semester: 4, syllabusVersion: '2023-24', aliases: ['ESE', 'KOE043'] },
  { code: 'BOE405', name: 'Sensor and Instrumentation', shortName: 'SI', semester: 4, syllabusVersion: '2023-24', aliases: ['SI', 'KOE044'] },
  { code: 'BOE406', name: 'Basic Data Structures and Algorithms', shortName: 'BDSA', semester: 4, syllabusVersion: '2023-24', aliases: ['BDSA', 'KOE045'] },
  { code: 'BOE407', name: 'Basics of Database Management Systems', shortName: 'BDBMS', semester: 4, syllabusVersion: '2023-24', aliases: ['BDBMS'] },
  { code: 'BOE408', name: 'Analog Electronics Circuits', shortName: 'AEC', semester: 4, syllabusVersion: '2023-24', aliases: ['AEC', 'KOE047'] },
  { code: 'BOE409', name: 'Electronics Engineering', shortName: 'EE', semester: 4, syllabusVersion: '2023-24', aliases: ['EE', 'KOE048'] },
  { code: 'BOE410', name: 'Digital Electronics', shortName: 'DE', semester: 4, syllabusVersion: '2023-24', aliases: ['DE', 'KOE049'] },
  { code: 'BOE411', name: 'Polymer Science and Technology', shortName: 'PST', semester: 4, syllabusVersion: '2023-24', aliases: ['PST'] },
  { code: 'BOE412', name: 'Laser System and Applications', shortName: 'LSA', semester: 4, syllabusVersion: '2023-24', aliases: ['LSA'] },
  { code: 'BOE413', name: 'Food Science and Nutrition', shortName: 'FSN', semester: 4, syllabusVersion: '2023-24', aliases: ['FSN'] },
  { code: 'BOE414', name: 'Building Science and Engineering', shortName: 'BSE', semester: 4, syllabusVersion: '2023-24', aliases: ['BSE'] },

  // Sem 5 branch-allied
  { code: 'BCAI051', name: 'Mathematical Foundation AI ML and Data Science', shortName: 'MFAIML', semester: 5, syllabusVersion: '2024-25', aliases: ['MFAIML'], branches: ['CSE'] },
  { code: 'BCAI052', name: 'Natural Language Processing', shortName: 'NLP', semester: 5, syllabusVersion: '2024-25', aliases: ['NLP'], branches: ['CSE-AIML'] },
  { code: 'BCDS051', name: 'Business Intelligence and Analytics', shortName: 'BIA', semester: 5, syllabusVersion: '2024-25', aliases: ['BIA'], branches: ['CSE'] },
  { code: 'BCDS501', name: 'Introduction to Data Analytics and Visualization', shortName: 'IDAV', semester: 5, syllabusVersion: '2024-25', aliases: ['IDAV'], branches: ['CSE'] },

  // Sem 6 Open Electives & branch-allied
  { code: 'BOE060', name: 'Idea to Business Model', shortName: 'ITBM', semester: 6, syllabusVersion: '2024-25', aliases: ['ITBM'] },
  { code: 'BOE061', name: 'Real Time Systems', shortName: 'RTS', semester: 6, syllabusVersion: '2024-25', aliases: ['RTS'] },
  { code: 'BOE062', name: 'Embedded System', shortName: 'ES', semester: 6, syllabusVersion: '2024-25', aliases: ['ES'] },
  { code: 'BOE063', name: 'Introduction to MEMS', shortName: 'MEMS', semester: 6, syllabusVersion: '2024-25', aliases: ['MEMS'] },
  { code: 'BOE064', name: 'Object Oriented Programming', shortName: 'OOP', semester: 6, syllabusVersion: '2024-25', aliases: ['OOP'] },
  { code: 'BOE065', name: 'Computer Based Numerical Techniques', shortName: 'CBNT', semester: 6, syllabusVersion: '2024-25', aliases: ['CBNT'] },
  { code: 'BOE066', name: 'GIS and Remote Sensing', shortName: 'GIS', semester: 6, syllabusVersion: '2024-25', aliases: ['GIS'] },
  { code: 'BOE069', name: 'Understanding the Human Being Comprehensively', shortName: 'UHB', semester: 6, syllabusVersion: '2024-25', aliases: ['UHB'] },
  { code: 'BCAI061', name: 'Cyber Forensic Analytics', shortName: 'CFA', semester: 6, syllabusVersion: '2024-25', aliases: ['CFA'], branches: ['CSE-AIML'] },
  { code: 'BCAI601', name: 'Machine Learning Techniques', shortName: 'MLT', semester: 6, syllabusVersion: '2024-25', aliases: ['MLT'], branches: ['CSE-AIML'] },
  { code: 'BCAM061', name: 'Social Media Analytics', shortName: 'SMA', semester: 6, syllabusVersion: '2024-25', aliases: ['SMA'], branches: ['CSE-AIML'] },
  { code: 'BCAM062', name: 'Stream Processing and Analytics', shortName: 'SPA', semester: 6, syllabusVersion: '2024-25', aliases: ['SPA'], branches: ['CSE-AIML'] },
  { code: 'BCDS061', name: 'Image Analytics', shortName: 'IA', semester: 6, syllabusVersion: '2024-25', aliases: ['IA'], branches: ['CSE-DS'] },
  { code: 'BCDS601', name: 'Big Data and Analytics', shortName: 'BDA', semester: 6, syllabusVersion: '2024-25', aliases: ['BDA'], branches: ['CSE-DS'] },

  // Sem 7 Open Electives & branch-allied
  { code: 'BAI071', name: 'Blockchain Architecture and Design', shortName: 'BAD', semester: 7, syllabusVersion: '2025-26', aliases: ['BAD'], branches: ['CSE-AIML'] },
  { code: 'BAI701', name: 'Deep Learning', shortName: 'DL', semester: 7, syllabusVersion: '2025-26', aliases: ['DL', 'KDS078'], branches: ['CSE', 'CSE-AIML'] },
  { code: 'BOE071', name: 'Filter Design', shortName: 'FD', semester: 7, syllabusVersion: '2025-26', aliases: ['FD'] },
  { code: 'BOE072', name: 'Bioeconomics', shortName: 'BIOECO', semester: 7, syllabusVersion: '2025-26', aliases: ['BIOECO'] },
  { code: 'BOE073', name: 'Machine Learning', shortName: 'ML', semester: 7, syllabusVersion: '2025-26', aliases: ['ML'] },
  { code: 'BOE074', name: 'Renewable Energy Resources', shortName: 'RER', semester: 7, syllabusVersion: '2025-26', aliases: ['RER'] },
  { code: 'BOE075', name: 'Operations Research', shortName: 'OR', semester: 7, syllabusVersion: '2025-26', aliases: ['OR'] },
  { code: 'BOE076', name: 'Vision for Human Society', shortName: 'VHS', semester: 7, syllabusVersion: '2025-26', aliases: ['VHS', 'KOE076'] },
  { code: 'BOE077', name: 'Design Thinking', shortName: 'DT', semester: 7, syllabusVersion: '2025-26', aliases: ['DT'] },
  { code: 'BOE078', name: 'Soil and Water Conservation Engineering', shortName: 'SWCE', semester: 7, syllabusVersion: '2025-26', aliases: ['SWCE'] },
  { code: 'BOE079', name: 'Introduction to Womens and Gender Studies', shortName: 'WGS', semester: 7, syllabusVersion: '2025-26', aliases: ['WGS'] }
];

const STATIC_CATALOG_ENTRIES: readonly StaticCatalogEntry[] = [
  ...SYLLABUS_SUBJECTS.map((entry): StaticCatalogEntry => ({
    ...entry,
    shortName: STATIC_SUBJECT_SHORT_NAMES[entry.code] || '',
    branches: entry.code === 'BCAM051' || entry.code === 'BCAI501' ? ['CSE', 'CSE-AIML'] : ['CSE']
  })),
  ...EXTRA_STATIC_SUBJECTS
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
