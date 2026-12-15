import type { Material, Subject } from './types';
import { findSyllabusSubject, resolveCanonicalSubjectName } from './syllabus-catalog.ts';
import { STATIC_SUBJECT_SHORT_NAMES, staticSubjects } from './static-subjects.ts';

// Explicit display aliases only. Unknown subjects retain their full name.
const NOTE_SUBJECT_SHORT_NAMES: Record<string, string> = {
  // Sem 1 & 2
  quantumphysicsandapplications: 'QPA',
  appliedchemistryforsmartsystems: 'ACSS',
  calculusandlinearalgebra: 'CLA',
  programminglanguages: 'PL',
  fundamentalsofelectricalengineering: 'BEE',
  fundamentalsofelectronicsengineering: 'ECE',
  fundamentalsofmechanicalengineering: 'FME',
  introductiontoindianknowledgesystem: 'IKS',
  professionalcommunicationandtechnicalwriting: 'PCTW',
  professionalcommunicationtechnicalwriting: 'PCTW',
  introductiontoaiandpromptengineering: 'AIPE',
  introductiontoaipromptengineering: 'AIPE',
  environmentsustainability: 'EVS',
  environmentandsustainability: 'EVS',
  numericalmethods: 'NM',
  essentialsofdatastructures: 'EDS',
  programmingforproblemsolving: 'PPS',
  // Sem 3 & 4
  datastructure: 'DS',
  datastructures: 'DS',
  datastructurelab: 'DS Lab',
  datastructureslab: 'DS Lab',
  computerorganizationandarchitecture: 'COA',
  computerorganizationandarchitecturelab: 'COA Lab',
  discretestructurestheoryoflogic: 'DSTL',
  discretestructuresandtheoryoflogic: 'DSTL',
  webdesigningworkshop: 'WDW',
  cybersecurity: 'CS',
  pythonprogramming: 'Python',
  universalhumanvalueandprofessionalethics: 'UHV',
  technicalcommunication: 'TC',
  operatingsystem: 'OS',
  operatingsystems: 'OS',
  operatingsystemlab: 'OS Lab',
  theoryofautomataandformallanguages: 'TAFL',
  objectorientedprogrammingwithjava: 'OOPJ',
  objectorientedprogrammingwithjavalab: 'OOPJ Lab',
  electricandhybridvehicles: 'EHV',
  automationandrobotics: 'AR',
  materialscience: 'MS',
  energyscienceandengineering: 'ESE',
  sensorandinstrumentation: 'SI',
  basicdatastructuresandalgorithms: 'BDSA',
  analogelectronicscircuits: 'AEC',
  electronicsengineering: 'EE',
  digitalelectronics: 'DE',
  polymerscienceandtechnology: 'PST',
  lasersystemandapplications: 'LSA',
  foodscienceandnutrition: 'FSN',
  buildingscienceandengineering: 'BSE',
  // Sem 5 & 6
  databasemanagementsystem: 'DBMS',
  databasemanagementsystems: 'DBMS',
  databasemanagementsystemslab: 'DBMS Lab',
  webtechnology: 'WT',
  webtechnologylab: 'WT Lab',
  designandanalysisofalgorithm: 'DAA',
  designandanalysisofalgorithms: 'DAA',
  designandanalysisofalgorithmlab: 'DAA Lab',
  statisticalcomputing: 'SC',
  dataanalytics: 'DA',
  computergraphics: 'CG',
  objectorientedsystemdesignwithc: 'OOSD',
  objectorientedsystemdesign: 'OOSD',
  machinelearningtechniques: 'MLT',
  machinelearningandtechniques: 'MLT',
  machinelearning: 'ML',
  applicationofsoftcomputing: 'ASC',
  imageprocessing: 'IP',
  datawarehousinganddatamining: 'DWDM',
  constitutionofindia: 'COI',
  essenceofindiantraditionalknowledge: 'EITK',
  mathematicalfoundationaimlanddatascience: 'MFAIML',
  naturallanguageprocessing: 'NLP',
  businessintelligenceandanalytics: 'BIA',
  introductiontodataanalyticsandvisualization: 'IDAV',
  softwareengineering: 'SE',
  softwareengineeringlab: 'SE Lab',
  compilerdesign: 'CD',
  compilerdesignlab: 'CD Lab',
  computernetwork: 'CN',
  computernetworks: 'CN',
  computernetworkslab: 'CN Lab',
  bigdata: 'BD',
  augmentedvirtualreality: 'ARVR',
  augmentedandvirtualreality: 'ARVR',
  blockchainarchitecturedesign: 'BAD',
  blockchainarchitectureanddesign: 'BAD',
  datacompression: 'DC',
  ideatobusinessmodel: 'ITBM',
  realtimesystems: 'RTS',
  embeddedsystem: 'ES',
  embeddedsystems: 'ES',
  introductiontomems: 'MEMS',
  objectorientedprogramming: 'OOP',
  computerbasednumericaltechniques: 'CBNT',
  gisandremotesensing: 'GIS',
  basicsofdatabasemanagementsystem: 'BDBMS',
  basicsofdatabasemanagementsystems: 'BDBMS',
  softwareprojectmanagement: 'SPM',
  understandingthehumanbeingcomprehensively: 'UHB',
  cyberforensicanalytics: 'CFA',
  socialmediaanalytics: 'SMA',
  streamprocessingandanalytics: 'SPA',
  imageanalytics: 'IA',
  bigdataandanalytics: 'BDA',
  // Sem 7 & 8
  artificialintelligence: 'AI',
  artificialintelligencelab: 'AI Lab',
  internetofthings: 'IoT',
  cloudcomputing: 'CC',
  cryptographyandnetworksecurity: 'CNS',
  cryptographynetworksecurity: 'CNS',
  designdevelopmentofapplications: 'DDA',
  designanddevelopmentofapplications: 'DDA',
  deeplearning: 'DL',
  filterdesign: 'FD',
  bioeconomics: 'BIOECO',
  renewableenergyresources: 'RER',
  operationsresearch: 'OR',
  visionforhumansociety: 'VHS',
  designthinking: 'DT',
  soilandwaterconservationengineering: 'SWCE',
  introductiontowomensandgenderstudies: 'WGS'
};

const SHORT_ACRONYM_RE = /^[A-Z0-9]{2,10}$/;
const RAW_SUBJECT_CODE_RE = /^[A-Z]{2,4}\d{3}[A-Z]?$/;

const STATIC_NAME_TO_SHORT_NAME: Map<string, string> = (() => {
  const map = new Map<string, string>();
  for (const entry of staticSubjects()) {
    const code = entry.code.trim().toUpperCase();
    const shortName =
      entry.shortName?.trim().toUpperCase() || STATIC_SUBJECT_SHORT_NAMES[code] || '';
    if (!shortName) continue;
    const normalizedName = entry.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (normalizedName && !map.has(normalizedName)) {
      map.set(normalizedName, shortName);
    }
    const normalizedCode = code.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (normalizedCode && !map.has(normalizedCode)) {
      map.set(normalizedCode, shortName);
    }
  }
  return map;
})();

export type SubjectShortNameInput =
  | string
  | (Pick<Subject, 'name'> &
      Partial<Pick<Subject, 'code' | 'semester' | 'shortName' | 'aliases'>>);

function pickShortestAliasAcronym(aliases?: readonly string[]): {
  preferred: string | null;
  codeFallback: string | null;
} {
  if (!Array.isArray(aliases) || aliases.length === 0) {
    return { preferred: null, codeFallback: null };
  }
  let preferred: string | null = null;
  let codeFallback: string | null = null;
  for (const raw of aliases) {
    const trimmed = String(raw || '').trim();
    if (!SHORT_ACRONYM_RE.test(trimmed)) continue;
    if (RAW_SUBJECT_CODE_RE.test(trimmed)) {
      if (!codeFallback || trimmed.length < codeFallback.length) {
        codeFallback = trimmed;
      }
    } else if (!preferred || trimmed.length < preferred.length) {
      preferred = trimmed;
    }
  }
  return { preferred, codeFallback };
}

/**
 * Returns the concise display abbreviation for a subject object or name (or null if none is defined).
 */
export function formatSubjectShortName(
  subjectOrName: SubjectShortNameInput,
  semester?: number
): string | null {
  if (!subjectOrName) return null;

  const isObj = typeof subjectOrName === 'object';
  const rawName = isObj ? subjectOrName.name : subjectOrName;
  const effectiveSemester = semester ?? (isObj ? subjectOrName.semester : undefined);

  let codeFallbackAlias: string | null = null;
  if (isObj) {
    const explicitShort = String(subjectOrName.shortName || '').trim().toUpperCase();
    if (explicitShort) return explicitShort;

    const { preferred, codeFallback } = pickShortestAliasAcronym(subjectOrName.aliases);
    if (preferred) return preferred;
    codeFallbackAlias = codeFallback;

    const explicitCode = String(subjectOrName.code || '').trim().toUpperCase();
    if (explicitCode && Object.prototype.hasOwnProperty.call(STATIC_SUBJECT_SHORT_NAMES, explicitCode)) {
      return STATIC_SUBJECT_SHORT_NAMES[explicitCode];
    }
  }

  const cleaned = String(rawName || '').trim();
  if (cleaned) {
    const canonical = resolveCanonicalSubjectName(cleaned, effectiveSemester);
    const key = canonical.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (Object.prototype.hasOwnProperty.call(NOTE_SUBJECT_SHORT_NAMES, key)) {
      return NOTE_SUBJECT_SHORT_NAMES[key];
    }
    const rawKey = cleaned.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (Object.prototype.hasOwnProperty.call(NOTE_SUBJECT_SHORT_NAMES, rawKey)) {
      return NOTE_SUBJECT_SHORT_NAMES[rawKey];
    }
    const staticByName = STATIC_NAME_TO_SHORT_NAME.get(key) || STATIC_NAME_TO_SHORT_NAME.get(rawKey);
    if (staticByName) {
      return staticByName;
    }

    const codeFromCatalog = findSyllabusSubject(cleaned, effectiveSemester)?.code;
    if (codeFromCatalog && Object.prototype.hasOwnProperty.call(STATIC_SUBJECT_SHORT_NAMES, codeFromCatalog)) {
      return STATIC_SUBJECT_SHORT_NAMES[codeFromCatalog];
    }

    const upperCleaned = cleaned.toUpperCase();
    if (Object.prototype.hasOwnProperty.call(STATIC_SUBJECT_SHORT_NAMES, upperCleaned)) {
      return STATIC_SUBJECT_SHORT_NAMES[upperCleaned];
    }
  }

  return codeFallbackAlias;
}

const UNIT_PREFIX_RE = /^(?:unit|u)[\s_-]*\d+$/i;
const UNIT_FIRST_RE = /^(?:unit|u)[\s_-]*\d+[\s_]*[:\-—–][\s_]*(.+)$/i;
const TRAILING_DESCRIPTOR_RE =
  /(?:[\s_-]*[([](?:one[\s_-]*shot|handwritten|complete[\s_-]*notes?|all[\s_-]*units?|notes?|pyqs?|syllabus)[)\]]|[\s_:-]+(?:one[\s_-]*shot|handwritten|complete[\s_-]*notes?|all[\s_-]*units?|notes?|pyqs?|syllabus))$/i;

function cleanSegment(value: string): string {
  return value.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function resolveSubjectSegment(segment: string, semester?: number): string {
  const cleaned = cleanSegment(segment);
  if (!cleaned) return '';

  const direct = resolveCanonicalSubjectName(cleaned, semester);
  if (direct !== cleaned || findSyllabusSubject(cleaned, semester)) {
    return direct;
  }

  let candidate = cleaned;
  while (TRAILING_DESCRIPTOR_RE.test(candidate)) {
    const stripped = candidate.replace(TRAILING_DESCRIPTOR_RE, '').trim();
    if (!stripped || stripped === candidate) break;
    const match = findSyllabusSubject(stripped, semester);
    if (match) return match.name;
    candidate = stripped;
  }

  return cleaned;
}

/**
 * Formats a material page count as a full singular/plural label (e.g., "12 pages", "1 page").
 */
export function formatPageCount(pageCount?: number): string {
  if (typeof pageCount !== 'number' || !Number.isInteger(pageCount) || pageCount < 1) {
    return '';
  }
  return pageCount === 1 ? '1 page' : `${pageCount} pages`;
}

/**
 * Extracts a concise subject name from a material title when no Subject object is attached.
 */
function extractSubjectName(
  material: Pick<Material, 'title' | 'type'> & Partial<Pick<Material, 'semester'>>
): string {
  const raw = String(material.title || '')
    .trim()
    .replace(/\.pdf$/i, '')
    .trim();
  if (!raw) return 'Study Material';

  const emDashParts = raw.split(/\s+[—–]\s+/);
  if (emDashParts.length > 1 && emDashParts[0].trim()) {
    const first = cleanSegment(emDashParts[0]);
    if ((UNIT_PREFIX_RE.test(first) || /^all[\s_-]*units?$/i.test(first)) && emDashParts[1]?.trim()) {
      return resolveSubjectSegment(emDashParts[1], material.semester);
    }
    return resolveSubjectSegment(first, material.semester);
  }

  const unitFirst = UNIT_FIRST_RE.exec(raw);
  if (unitFirst?.[1]?.trim()) {
    return resolveSubjectSegment(unitFirst[1], material.semester);
  }

  const unitSplit = raw.split(
    /[\s_]*[-:][\s_]*(?:unit|u)[\s_-]*\d+(?=$|[\s_.:-])|[\s_]+(?:unit|u)[\s_-]*\d+(?=$|[\s_.:-])/i
  );
  if (unitSplit.length > 1 && unitSplit[0].trim()) {
    return resolveSubjectSegment(unitSplit[0], material.semester);
  }

  const colonParts = raw.split(/\s*:\s*/);
  if (colonParts.length > 1 && colonParts[0].trim() && !UNIT_PREFIX_RE.test(cleanSegment(colonParts[0]))) {
    return resolveSubjectSegment(colonParts[0], material.semester);
  }

  return resolveSubjectSegment(raw, material.semester);
}

function extractPyqSession(
  material: Pick<Material, 'title' | 'examSession'>
): string {
  const rawSession = String(material.examSession || '')
    .trim()
    .replace(/\s*\((Odd|Even)\)\s*/gi, '')
    .replace(/\s+\b(Odd|Even)\b\s*/gi, ' ')
    .trim();
  if (rawSession) return rawSession;
  return /(20\d{2}[-–]\d{2,4})/.exec(String(material.title || ''))?.[1]?.replace('–', '-') || '';
}

function extractPyqParity(
  material: Pick<Material, 'title' | 'examSession'> & Partial<Pick<Material, 'examParity'>>
): 'Odd' | 'Even' | '' {
  if (material.examParity === 'Odd' || material.examParity === 'Even') {
    return material.examParity;
  }
  const sessionParity = /\((Odd|Even)\)|\b(Odd|Even)\b/i.exec(String(material.examSession || ''));
  const titleParity = /\((Odd|Even)\)|\b(Odd|Even)(?:\s+Sem(?:ester)?)?\b/i.exec(
    String(material.title || '')
  );
  const raw =
    sessionParity?.[1] ||
    sessionParity?.[2] ||
    titleParity?.[1] ||
    titleParity?.[2] ||
    '';
  if (!raw) return '';
  return raw.toLowerCase() === 'odd' ? 'Odd' : 'Even';
}

function extractPyqPaperCode(
  material: Pick<Material, 'title'> & Partial<Pick<Material, 'paperCode'>>,
  allowFullTitleFallback: boolean
): string {
  const explicit = String(material.paperCode || '').trim().toUpperCase();
  if (explicit) return explicit;
  const title = String(material.title || '');
  const emDashParts = title.split(/\s+[—–]\s+/);
  if (emDashParts.length > 1) {
    const afterEmDash = emDashParts.slice(1).join(' ');
    const afterMatch = /\b([A-Z]{2,4}\d{3}[A-Z]?)\b/i.exec(afterEmDash);
    if (afterMatch?.[1]) return afterMatch[1].toUpperCase();
  }
  if (allowFullTitleFallback) {
    const fullMatch = /\b([A-Z]{2,4}\d{3}[A-Z]?)\b/i.exec(title);
    if (fullMatch?.[1]) return fullMatch[1].toUpperCase();
  }
  return '';
}

/**
 * Resolves a human-readable unit/paper label for a material.
 */
function formatUnitLabel(
  material: Pick<Material, 'unit' | 'title' | 'type' | 'examSession'> &
    Partial<Pick<Material, 'examParity'>>
): string {
  const unit = String(material.unit || '').trim();
  if (unit) {
    if (/^(?:all|all[\s_-]*units?)$/i.test(unit)) return 'All Units';
    const match = /^(?:unit[\s_-]*|u)?(\d+)$/i.exec(unit);
    if (match) return `Unit ${match[1]}`;
    return unit;
  }

  const title = String(material.title || '');
  if (material.type === 'pyq') {
    const session = extractPyqSession(material);
    const parityRaw = extractPyqParity(material);
    const parity = parityRaw ? ` (${parityRaw})` : '';
    return session ? `PYQ ${session}${parity}` : `PYQ${parity}`;
  }
  if (material.type === 'syllabus') {
    return 'Syllabus';
  }

  if (/all[\s_-]*units?|complete[\s_-]+notes/i.test(title) && !/(?:unit|u)[\s_-]*\d+/i.test(title)) {
    return 'All Units';
  }
  const titleUnit = /(?:^|[\s_.:()\[\]-])(?:unit|u)[\s_-]*(\d+)(?=$|[\s_.:()\[\]-])/i.exec(title);
  if (titleUnit) return `Unit ${titleUnit[1]}`;

  return '';
}

/**
 * Returns whether a material's title marks it as a One Shot note.
 */
export function isOneShotMaterial(material: Pick<Material, 'title'>): boolean {
  return /(?:^|[\s_.:()\[\]-])one[\s_-]*shot(?=$|[\s_.:()\[\]-])/i.test(String(material.title || ''));
}

/**
 * Returns whether a material is a Handwritten note (by type or title).
 */
export function isHandwrittenMaterial(material: Pick<Material, 'title' | 'type'>): boolean {
  return (
    material.type === 'handwritten' ||
    /(?:^|[\s_.:()\[\]-])handwritten(?=$|[\s_.:()\[\]-])/i.test(String(material.title || ''))
  );
}

/**
 * Returns the special study-note style tag when the material is a One Shot or Handwritten note.
 */
export function formatNoteStyleTag(material: Pick<Material, 'title' | 'type'>): string {
  const isOneShot = isOneShotMaterial(material);
  const isHandwritten = isHandwrittenMaterial(material);

  if (isHandwritten && isOneShot) return 'Handwritten · One Shot';
  if (isOneShot) return 'One Shot';
  if (isHandwritten) return 'Handwritten';
  return '';
}

const GENERIC_LABEL_TOKENS_RE =
  /\b(?:one[\s_-]*shot|oneshot|handwritten|notes?|pyqs?|syllabus|pdf)\b/gi;
const LEADING_STYLE_PREFIX_RE = /^(?:one[\s_-]*shot|oneshot|handwritten)\s*[:\-—–]\s*/i;
const LEADING_UNIT_PREFIX_RE = /^(?:unit|u)[\s_-]*\d+(?:\s*[:\-—–]\s*|\s+|$)/i;
const TRAILING_STYLE_TAG_RE =
  /(?:\s*[(\[](?:one[\s_-]*shot|oneshot|handwritten|notes?|pyqs?)[)\]]|\s*[-—–:]\s*(?:one[\s_-]*shot|oneshot|handwritten|pyqs?))$/i;
const SPECIAL_UNIT_DETAIL_RE =
  /\b(?:pyqs?|solutions?|solved|question[\s_-]*bank|important[\s_-]*questions?|model[\s_-]*papers?|sample[\s_-]*papers?|cheat[\s_-]*sheets?|all[\s_-]*(?:\d+[\s_-]*)?notes?)\b/i;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripLeadingSubjectAndUnit(
  value: string,
  fullSubject: string,
  shortSubject: string | null,
  subjectCode?: string
): string {
  let candidate = value.trim();
  let changed = true;
  while (changed) {
    changed = false;
    if (LEADING_UNIT_PREFIX_RE.test(candidate)) {
      candidate = candidate.replace(LEADING_UNIT_PREFIX_RE, '').trim();
      changed = true;
    }
    for (const prefix of [fullSubject, shortSubject, subjectCode].filter((v): v is string => Boolean(v))) {
      const prefixRe = new RegExp(`^${escapeRegex(prefix)}(?:\\s*[:\\-—–]\\s*|\\s+|$)`, 'i');
      if (prefixRe.test(candidate)) {
        candidate = candidate.replace(prefixRe, '').trim();
        changed = true;
      }
    }
    const romanOrShortSubject = fullSubject
      .replace(/\s*[-–—]\s*(I|II|III|IV|V|1|2|3|4|5)$/i, '')
      .replace(/^Mathematics$/i, 'MATH');
    if (romanOrShortSubject && romanOrShortSubject !== fullSubject) {
      const altRe = new RegExp(
        `^${escapeRegex(romanOrShortSubject)}(?:[\\s_-]*(?:I|II|III|IV|V|\\d+))?(?:\\s*[:\\-—–]\\s*|\\s+|$)`,
        'i'
      );
      if (altRe.test(candidate)) {
        candidate = candidate.replace(altRe, '').trim();
        changed = true;
      }
    }
    const codePrefixRe = /^[A-Z]{2,4}[\s_-]*\d{3}[A-Z]?(?:\s*[:\-—–]\s*|\s+|$)/i;
    if (codePrefixRe.test(candidate)) {
      candidate = candidate.replace(codePrefixRe, '').trim();
      changed = true;
    }
  }
  return candidate;
}

function extractCustomTitleDetail(
  material: Pick<Material, 'title' | 'type'> & Partial<Pick<Material, 'semester'>>,
  fullSubject: string,
  shortSubject: string | null,
  subjectCode?: string
): string {
  const raw = cleanSegment(
    String(material.title || '')
      .trim()
      .replace(/\.pdf$/i, '')
      .trim()
  );
  if (!raw) return '';

  let candidate = raw;
  const emDashParts = raw.split(/\s+[—–]\s+/);
  if (emDashParts.length > 1 && emDashParts[0].trim()) {
    candidate = emDashParts.slice(1).join(' — ').trim();
  } else {
    const colonParts = raw.split(/\s*:\s*/);
    if (colonParts.length > 1 && colonParts[0].trim() && !UNIT_PREFIX_RE.test(cleanSegment(colonParts[0]))) {
      candidate = colonParts.slice(1).join(': ').trim();
    }
  }

  candidate = stripLeadingSubjectAndUnit(candidate, fullSubject, shortSubject, subjectCode);

  candidate = candidate.replace(LEADING_STYLE_PREFIX_RE, '').trim();
  while (TRAILING_STYLE_TAG_RE.test(candidate)) {
    const stripped = candidate.replace(TRAILING_STYLE_TAG_RE, '').trim();
    if (!stripped || stripped === candidate) break;
    candidate = stripped;
  }
  candidate = candidate.replace(/^[\s\-—–:]+|[\s\-—–:]+$/g, '').trim();

  candidate = stripLeadingSubjectAndUnit(candidate, fullSubject, shortSubject, subjectCode);

  const meaningful = candidate
    .replace(/[()\[\]{}.,:;_\-—–]+/g, ' ')
    .replace(GENERIC_LABEL_TOKENS_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return meaningful ? candidate : '';
}

export type SimpleMaterialTitleOptions = {
  subjectName?: string;
  subjectCode?: string;
  subjectShortName?: string;
  inSubjectView?: boolean;
};

/**
 * Formats a concise note display label:
 * - In subject view (`inSubjectView: true`): omits repeated subject names and highlights Unit/Style/Educator or Session/Parity/PaperCode.
 * - Outside subject view: "Subject abbreviation - Unit Number - Educator Name - One Shot / Handwritten".
 */
export function formatSimpleMaterialTitle(
  material: Pick<Material, 'title' | 'source' | 'type' | 'unit' | 'examSession'> &
    Partial<Pick<Material, 'semester' | 'paperCode' | 'examParity' | 'subjectName' | 'subjectCode'>>,
  subjectNameOrOptions?: string | SimpleMaterialTitleOptions,
  maybeOptions?: SimpleMaterialTitleOptions
): string {
  const options: SimpleMaterialTitleOptions =
    typeof subjectNameOrOptions === 'string'
      ? { ...maybeOptions, subjectName: subjectNameOrOptions || maybeOptions?.subjectName }
      : subjectNameOrOptions && typeof subjectNameOrOptions === 'object'
        ? subjectNameOrOptions
        : maybeOptions || {};

  const explicitSubject = (options.subjectName || material.subjectName || '').trim();
  const effectiveSubjectCode = (options.subjectCode || material.subjectCode || '').trim().toUpperCase();
  const fullSubject = explicitSubject
    ? resolveCanonicalSubjectName(explicitSubject, material.semester)
    : extractSubjectName(material);
  const rawSource = String(material.source || '').trim();
  const isLabSource = rawSource === 'AKTU Lab';
  const useShortName =
    !isLabSource && (material.type === 'notes' || material.type === 'handwritten' || material.type === 'pyq');
  const explicitShort = (options.subjectShortName || '').trim().toUpperCase();
  const shortSubject = useShortName
    ? explicitShort ||
      formatSubjectShortName(
        {
          name: fullSubject,
          ...(effectiveSubjectCode ? { code: effectiveSubjectCode } : {}),
          ...(material.semester ? { semester: material.semester } : {})
        },
        material.semester
      )
    : null;

  const rawUnitLabel = formatUnitLabel(material);
  const customDetail = extractCustomTitleDetail(material, fullSubject, shortSubject, effectiveSubjectCode);
  const educator = rawSource && !isLabSource ? rawSource : '';
  const styleTag = formatNoteStyleTag(material);

  if (options.inSubjectView) {
    if (material.type === 'pyq') {
      const session = extractPyqSession(material);
      const parity = extractPyqParity(material);
      const paperCode = extractPyqPaperCode(material, true);
      const sessionParity = session
        ? `${session}${parity ? ` (${parity})` : ''}`
        : parity
          ? `PYQ (${parity})`
          : '';
      if (paperCode) {
        return sessionParity ? `${sessionParity} · ${paperCode}` : `PYQ · ${paperCode}`;
      }
      if (session) return `${session}${parity ? ` (${parity})` : ''} PYQ`;
      if (parity) return `PYQ (${parity})`;
      return customDetail || 'PYQ';
    }

    const showUnitPlusDetail = Boolean(
      rawUnitLabel && customDetail && SPECIAL_UNIT_DETAIL_RE.test(customDetail)
    );
    const unitLabel = !rawUnitLabel ? customDetail : rawUnitLabel;
    const parts: string[] = [];
    if (unitLabel) {
      parts.push(unitLabel);
    }
    if (styleTag && !parts.some((p) => p.toLowerCase() === styleTag.toLowerCase())) {
      parts.push(styleTag);
    }
    if (showUnitPlusDetail && !parts.some((p) => p.toLowerCase() === customDetail.toLowerCase())) {
      parts.push(customDetail);
    }
    if (educator && !parts.some((p) => p.toLowerCase() === educator.toLowerCase())) {
      parts.push(educator);
    }
    return parts.length > 0 ? parts.join(' · ') : shortSubject || fullSubject || formatFullMaterialName(material);
  }

  const subject = shortSubject || fullSubject;
  const isPyqWithSessionOrParity = material.type === 'pyq' && rawUnitLabel !== 'PYQ';
  const showUnitPlusDetail =
    !isPyqWithSessionOrParity &&
    Boolean(rawUnitLabel && customDetail && SPECIAL_UNIT_DETAIL_RE.test(customDetail));
  const unitLabel =
    !rawUnitLabel || (material.type === 'pyq' && rawUnitLabel === 'PYQ')
      ? customDetail || rawUnitLabel
      : rawUnitLabel;

  const parts: string[] = [subject];
  if (unitLabel && !subject.toLowerCase().includes(unitLabel.toLowerCase())) {
    parts.push(unitLabel);
  }
  if (showUnitPlusDetail && !parts.some((p) => p.toLowerCase() === customDetail.toLowerCase())) {
    parts.push(customDetail);
  }
  if (educator && educator.toLowerCase() !== subject.toLowerCase()) {
    parts.push(educator);
  }
  if (styleTag) {
    parts.push(styleTag);
  }
  return parts.join(' - ');
}

/**
 * Returns the full unshortened material name shown on long press.
 */
export function formatFullMaterialName(material: Pick<Material, 'title'>): string {
  return String(material.title || '').trim() || 'Untitled material';
}
