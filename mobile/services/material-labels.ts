import type { Material } from './types';
import { findSyllabusSubject, resolveCanonicalSubjectName } from './syllabus-catalog.ts';

// Explicit display aliases only. Unknown subjects retain their full name.
const NOTE_SUBJECT_SHORT_NAMES: Record<string, string> = {
  // Sem 1 & 2
  fundamentalsofelectricalengineering: 'BEE',
  fundamentalsofelectronicsengineering: 'ECE',
  fundamentalsofmechanicalengineering: 'FME',
  introductiontoindianknowledgesystem: 'IKS',
  environmentsustainability: 'EVS',
  environmentandsustainability: 'EVS',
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
  datacompression: 'DC',
  basicsofdatabasemanagementsystem: 'Basics of DBMS',
  softwareprojectmanagement: 'SPM',
  // Sem 7 & 8
  artificialintelligence: 'AI',
  artificialintelligencelab: 'AI Lab',
  internetofthings: 'IoT',
  cloudcomputing: 'CC',
  cryptographyandnetworksecurity: 'CNS',
  cryptographynetworksecurity: 'CNS',
  designdevelopmentofapplications: 'DDA',
  designanddevelopmentofapplications: 'DDA'
};

/**
 * Returns the concise display abbreviation for a subject name (or null if none is defined).
 */
export function formatSubjectShortName(subjectName: string, semester?: number): string | null {
  const cleaned = String(subjectName || '').trim();
  if (!cleaned) return null;
  const canonical = resolveCanonicalSubjectName(cleaned, semester);
  const key = canonical.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (Object.prototype.hasOwnProperty.call(NOTE_SUBJECT_SHORT_NAMES, key)) {
    return NOTE_SUBJECT_SHORT_NAMES[key];
  }
  return null;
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

/**
 * Resolves a human-readable unit/paper label for a material.
 */
function formatUnitLabel(
  material: Pick<Material, 'unit' | 'title' | 'type' | 'examSession'>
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
    const session =
      String(material.examSession || '').trim() ||
      /(20\d{2}[-–]\d{2,4})/.exec(title)?.[1].replace('–', '-') ||
      '';
    const parityMatch = /\((Odd|Even)\)|\b(Odd|Even)(?:\s+Sem(?:ester)?)?\b/i.exec(title);
    const parityRaw = parityMatch ? (parityMatch[1] || parityMatch[2]) : '';
    const parity = parityRaw ? ` (${parityRaw[0].toUpperCase()}${parityRaw.slice(1).toLowerCase()})` : '';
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

/**
 * Formats a concise note display label:
 * "Subject abbreviation - Unit Number - Educator Name - One Shot / Handwritten".
 */
export function formatSimpleMaterialTitle(
  material: Pick<Material, 'title' | 'source' | 'type' | 'unit' | 'examSession'> &
    Partial<Pick<Material, 'semester'>>,
  subjectName?: string
): string {
  const explicitSubject = (subjectName || '').trim();
  const fullSubject = explicitSubject
    ? resolveCanonicalSubjectName(explicitSubject, material.semester)
    : extractSubjectName(material);
  const useShortName =
    material.type === 'notes' || material.type === 'handwritten' || material.type === 'pyq';
  const shortSubject = useShortName ? formatSubjectShortName(fullSubject, material.semester) : null;
  const subject = shortSubject || fullSubject;
  const unitLabel = formatUnitLabel(material);
  const educator = String(material.source || '').trim();
  const styleTag = formatNoteStyleTag(material);

  const parts: string[] = [subject];
  if (unitLabel && !subject.toLowerCase().includes(unitLabel.toLowerCase())) {
    parts.push(unitLabel);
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
