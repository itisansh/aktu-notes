import { isHandwrittenMaterial, isOneShotMaterial } from './material-labels.ts';
import type { AcademicYear } from './theme';
import type { Material, SourceSummary, Subject } from './types';

export type MaterialSection = 'notes' | 'handwritten' | 'pyq' | 'syllabus';
export type BrowseStep = 'sources' | 'years' | 'subjects' | 'materials';
export type NotesStyleFilter = 'all' | 'one-shot' | 'handwritten';

export type EducatorPreset = {
  source: string;
  subtitle: string;
  color: string;
};

export type EducatorCardItem = SourceSummary & {
  subtitle: string;
  color: string;
};

const EMPTY_YEARS = (): SourceSummary['years'] => ({
  1: { materials: 0, subjects: 0 },
  2: { materials: 0, subjects: 0 },
  3: { materials: 0, subjects: 0 },
  4: { materials: 0, subjects: 0 }
});

const EDUCATOR_PRESETS: Partial<Record<MaterialSection, EducatorPreset[]>> = {
  notes: [
    { source: 'Multi Atoms', subtitle: 'All available notes, grouped by subject', color: '#D97706' },
    { source: 'Core Concepts', subtitle: 'All available notes, grouped by subject', color: '#16A34A' },
    { source: 'Bitwise Learning', subtitle: 'All available notes, grouped by subject', color: '#0284C7' }
  ],
  handwritten: [
    { source: 'Multi Atoms', subtitle: 'Browse handwritten notes by subject', color: '#D97706' },
    { source: 'Core Concepts', subtitle: 'Browse handwritten notes by subject', color: '#16A34A' },
    { source: 'Bitwise Learning', subtitle: 'Browse handwritten notes by subject', color: '#0284C7' }
  ]
};

const EXTRA_COLORS = ['#7C3AED', '#0D9488', '#D97706', '#2563EB'];

/**
 * Returns whether a catalogue section groups materials by educator/source before subjects.
 */
export function sectionHasEducator(section: MaterialSection | null): boolean {
  return section === 'notes' || section === 'handwritten';
}

/**
 * Merges curated educator presets with live API source summaries without dropping zero-count presets or newly uploaded educators.
 */
export function mergeEducatorSources(
  section: MaterialSection | null,
  apiSources: SourceSummary[]
): EducatorCardItem[] {
  const presets = (section && EDUCATOR_PRESETS[section]) || [];
  const byName = new Map<string, SourceSummary>();
  for (const item of apiSources) {
    byName.set(item.source.toLowerCase(), item);
  }

  const seen = new Set<string>();
  const result: EducatorCardItem[] = [];

  for (const preset of presets) {
    const key = preset.source.toLowerCase();
    seen.add(key);
    const matched = byName.get(key);
    result.push({
      source: matched?.source || preset.source,
      materialCount: matched?.materialCount ?? 0,
      subjectCount: matched?.subjectCount ?? 0,
      years: matched?.years ?? EMPTY_YEARS(),
      subtitle: preset.subtitle,
      color: preset.color
    });
  }

  let extraIdx = 0;
  for (const item of apiSources) {
    const key = item.source.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      ...item,
      subtitle: 'Uploaded study materials',
      color: EXTRA_COLORS[extraIdx++ % EXTRA_COLORS.length]
    });
  }

  return result;
}

/**
 * Deduplicates materials by _id while preserving source order.
 */
export function mergeUniqueMaterials(primary: Material[], secondary: Material[]): Material[] {
  const seen = new Set<string>();
  const out: Material[] = [];
  for (const item of [...primary, ...secondary]) {
    if (seen.has(item._id)) continue;
    seen.add(item._id);
    out.push(item);
  }
  return out;
}

/**
 * Filters study materials by note style (all, one-shot, or handwritten).
 */
export function filterNotesByStyle(items: Material[], style: NotesStyleFilter): Material[] {
  if (style === 'all') return items;
  const notes = items.filter(item => item.type === 'notes' || item.type === 'handwritten');
  if (style === 'one-shot') return notes.filter((item) => isOneShotMaterial(item));
  if (style === 'handwritten') return notes.filter((item) => isHandwrittenMaterial(item));
  return items;
}

/**
 * Detects whether a search query explicitly asks for One Shot notes (e.g. "one-shot", "one shot", "oneshot").
 */
export function isExplicitOneShotQuery(raw: string): boolean {
  return /\bone[\s_-]*shot\b|\boneshot\b/i.test(raw.trim());
}

/**
 * Detects whether a search query explicitly asks for Handwritten notes.
 */
export function isExplicitHandwrittenQuery(raw: string): boolean {
  return /^handwritten$/i.test(raw.trim());
}

/**
 * Normalizes user search text before sending to the API so hyphenated "one-shot"
 * never triggers MongoDB's "-shot" text-search negation.
 */
export function apiSearchQuery(raw: string): string {
  return raw
    .trim()
    .replace(/\b(one)[\s_-]+(shot)\b/gi, '$1 $2')
    .replace(/\boneshot\b/gi, 'one shot');
}

/**
 * Parses a user search string alongside the active section so queries like
 * "DBMS PYQ" (or searching "DBMS" inside the PYQ section) target PYQs cleanly.
 */
export function parseSectionSearchQuery(
  raw: string,
  activeSection: MaterialSection | null
): { query: string; targetSection: MaterialSection | null } {
  const normalized = apiSearchQuery(raw);
  const hasPyqKeyword = /\bpyqs?\b/i.test(normalized);
  const hasSyllabusKeyword = /\bsyllabus\b/i.test(normalized);

  if (activeSection === 'pyq' || (activeSection === null && hasPyqKeyword)) {
    const stripped = normalized.replace(/\bpyqs?\b/gi, ' ').replace(/\s+/g, ' ').trim();
    return { query: stripped, targetSection: 'pyq' };
  }
  if (activeSection === 'syllabus' || (activeSection === null && hasSyllabusKeyword)) {
    const stripped = normalized.replace(/\bsyllabus\b/gi, ' ').replace(/\s+/g, ' ').trim();
    return { query: stripped, targetSection: 'syllabus' };
  }
  return { query: normalized, targetSection: activeSection };
}

/**
 * Refines returned material search hits when the user explicitly queried "one-shot" or "handwritten".
 */
export function filterSearchMaterials(items: Material[], rawQuery: string): Material[] {
  if (isExplicitOneShotQuery(rawQuery)) {
    return items.filter((item) => isOneShotMaterial(item));
  }
  if (isExplicitHandwrittenQuery(rawQuery)) {
    return items.filter((item) => isHandwrittenMaterial(item));
  }
  return items;
}

/**
 * Extracts a numeric year key (e.g., 202526 for "2025-26", 202400 for "2024") for chronological sorting.
 */
function extractMaterialYearScore(material: Pick<Material, 'examSession' | 'title'>): number {
  const source = `${material.examSession || ''} ${material.title || ''}`;
  const match = /\b(20\d{2})(?:[\s_-]+(\d{2,4}))?\b/.exec(source);
  if (!match) return 0;
  const start = Number(match[1]);
  const rawEnd = match[2] ? Number(match[2]) : 0;
  const end = rawEnd >= 2000 ? rawEnd % 100 : rawEnd;
  return start * 100 + end;
}

/**
 * Extracts a numeric unit rank so Unit 1 comes first through Unit 5, followed by All Units / One Shot.
 */
function extractMaterialUnitRank(material: Pick<Material, 'unit' | 'title'>): number {
  const unit = String(material.unit || '').trim();
  const unitMatch = /^(?:unit[\s_-]*|u)?(\d+)$/i.exec(unit);
  if (unitMatch) return Number(unitMatch[1]);
  if (/^(?:all|all[\s_-]*units?)$/i.test(unit)) return 100;

  const title = String(material.title || '');
  const titleMatch = /(?:^|[\s_.:()\[\]-])(?:unit|u)[\s_-]*(\d+)(?=$|[\s_.:()\[\]-])/i.exec(title);
  if (titleMatch) return Number(titleMatch[1]);
  if (/all[\s_-]*units?|complete[\s_-]+notes|one[\s_-]*shot/i.test(title)) return 100;
  return 200;
}

/**
 * Ranks Even above Odd within the same academic session (Even runs after Odd).
 */
function extractPyqParityRank(material: Pick<Material, 'title'>): number {
  const title = String(material.title || '');
  if (/\(Even\)|\bEven(?:\s+Sem(?:ester)?)?\b/i.test(title)) return 2;
  if (/\(Odd\)|\bOdd(?:\s+Sem(?:ester)?)?\b/i.test(title)) return 1;
  return 0;
}

/**
 * Sorts materials predictably for students:
 * - PYQs: latest exam year first to oldest last (Even before Odd within the same session).
 * - Notes / Handwritten: Unit 1 first through Unit 5 (then All Units / One Shot), latest tie-broken.
 */
export function sortMaterialsForDisplay(items: Material[]): Material[] {
  return [...items].sort((a, b) => {
    const aPyq = a.type === 'pyq';
    const bPyq = b.type === 'pyq';
    if (aPyq && bPyq) {
      const yearDiff = extractMaterialYearScore(b) - extractMaterialYearScore(a);
      if (yearDiff !== 0) return yearDiff;
      const parityDiff = extractPyqParityRank(b) - extractPyqParityRank(a);
      if (parityDiff !== 0) return parityDiff;
      const aTime = a.createdAt ? Date.parse(a.createdAt) || 0 : 0;
      const bTime = b.createdAt ? Date.parse(b.createdAt) || 0 : 0;
      if (bTime !== aTime) return bTime - aTime;
      return a.title.localeCompare(b.title);
    }

    const aNote = a.type === 'notes' || a.type === 'handwritten';
    const bNote = b.type === 'notes' || b.type === 'handwritten';
    if (aNote && bNote) {
      const unitDiff = extractMaterialUnitRank(a) - extractMaterialUnitRank(b);
      if (unitDiff !== 0) return unitDiff;
      const yearDiff = extractMaterialYearScore(b) - extractMaterialYearScore(a);
      if (yearDiff !== 0) return yearDiff;
      const aTime = a.createdAt ? Date.parse(a.createdAt) || 0 : 0;
      const bTime = b.createdAt ? Date.parse(b.createdAt) || 0 : 0;
      if (bTime !== aTime) return bTime - aTime;
      return a.title.localeCompare(b.title);
    }

    if (a.semester !== b.semester) return a.semester - b.semester;
    return a.title.localeCompare(b.title);
  });
}

/**
 * Combines One Shot and Handwritten materials for the Browse Notes dashboard,
 * prioritizing materials matching the user's preferred academic year.
 */
export function mergeHighlightNotes(
  oneShotItems: Material[],
  handwrittenItems: Material[],
  preferredYear: AcademicYear | '' = ''
): Material[] {
  const merged = mergeUniqueMaterials(
    oneShotItems.filter((item) => isOneShotMaterial(item)),
    handwrittenItems.filter((item) => isHandwrittenMaterial(item))
  );
  const yearNum = preferredYear ? Number(preferredYear) : null;
  const preferredSemA = yearNum ? yearNum * 2 - 1 : -1;
  const preferredSemB = yearNum ? yearNum * 2 : -1;

  return merged.sort((a, b) => {
    const aPref = a.semester === preferredSemA || a.semester === preferredSemB ? 0 : 1;
    const bPref = b.semester === preferredSemA || b.semester === preferredSemB ? 0 : 1;
    if (aPref !== bPref) return aPref - bPref;
    if (a.semester !== b.semester) return a.semester - b.semester;
    return a.title.localeCompare(b.title);
  });
}

/**
 * Restricts materials to the user's selected academic year and/or semester when set.
 */
export function filterMaterialsForProfile(
  items: Material[],
  year: AcademicYear | '' = '',
  semester: number | null = null
): Material[] {
  if (semester && Number.isInteger(semester)) {
    return items.filter((item) => item.semester === semester);
  }
  if (year) {
    const yearNum = Number(year);
    const semA = yearNum * 2 - 1;
    const semB = yearNum * 2;
    return items.filter((item) => item.semester === semA || item.semester === semB);
  }
  return items;
}

export type BrowseFlowState = {
  section: MaterialSection | null;
  step: BrowseStep;
  selectedSource: string | null;
  browseYear: AcademicYear | 'all' | null;
  enteredViaYearList: boolean;
  fromDashboardHit?: boolean;
  branch?: string;
  semester: number | null;
  subject: Subject | null;
};

/**
 * Returns the idle dashboard BrowseFlowState before entering any section.
 */
export function createInitialBrowseState(preferredYear: AcademicYear | ''): BrowseFlowState {
  return {
    section: null,
    step: 'sources',
    selectedSource: null,
    browseYear: preferredYear || null,
    enteredViaYearList: false,
    fromDashboardHit: false,
    semester: null,
    subject: null
  };
}

/**
 * Returns a BrowseFlowState for global cross-section subject search.
 */
export function createGlobalSearchBrowseState(): BrowseFlowState {
  return {
    ...createInitialBrowseState(''),
    browseYear: 'all',
    step: 'subjects'
  };
}

/**
 * Computes initial Browse state when entering a section (Notes, Handwritten, PYQs, or Syllabus).
 */
export function enterBrowseSection(
  section: MaterialSection,
  preferredYear: AcademicYear | ''
): BrowseFlowState {
  const base = createInitialBrowseState(preferredYear);
  if (section === 'syllabus') return { ...base, section, step: 'materials', browseYear: null };
  if (sectionHasEducator(section)) {
    return { ...base, section };
  }
  const hasYear = preferredYear !== '';
  return {
    ...base,
    section,
    step: hasYear ? 'subjects' : 'years',
    browseYear: hasYear ? preferredYear : null,
    enteredViaYearList: !hasYear
  };
}

/**
 * Transitions Browse state directly to subjects (or years if no preferred year is set)
 * across all educators combined.
 */
export function enterDirectSubjectBrowse(
  state: BrowseFlowState,
  preferredYear: AcademicYear | ''
): BrowseFlowState {
  const hasYear = preferredYear !== '';
  return {
    ...state,
    selectedSource: null,
    browseYear: hasYear ? preferredYear : null,
    enteredViaYearList: !hasYear,
    semester: null,
    subject: null,
    step: hasYear ? 'subjects' : 'years'
  };
}

/**
 * Transitions Browse state after choosing an educator/source.
 * If a preferred year is already selected, opens Subjects directly; otherwise shows the Year list.
 */
export function selectEducatorSource(
  state: BrowseFlowState,
  source: string,
  preferredYear: AcademicYear | ''
): BrowseFlowState {
  const hasYear = preferredYear !== '';
  return {
    ...state,
    selectedSource: source,
    browseYear: hasYear ? preferredYear : null,
    enteredViaYearList: !hasYear,
    semester: null,
    subject: null,
    step: hasYear ? 'subjects' : 'years'
  };
}

/**
 * Transitions Browse state after choosing an academic year from the Year list.
 */
export function selectBrowseYear(
  state: BrowseFlowState,
  year: AcademicYear
): BrowseFlowState {
  return {
    ...state,
    browseYear: year,
    semester: null,
    subject: null,
    step: 'subjects'
  };
}

/**
 * Steps back one level in Browse navigation; returns null when already at the root of Browse.
 */
export function stepBackBrowseFlow(state: BrowseFlowState): BrowseFlowState | null {
  if (state.section === 'syllabus') return null;
  if (state.step === 'materials') {
    if (state.fromDashboardHit) {
      return null;
    }
    return {
      ...state,
      subject: null,
      step: 'subjects'
    };
  }

  if (state.step === 'subjects') {
    if (state.enteredViaYearList) {
      return {
        ...state,
        browseYear: null,
        branch: undefined,
        semester: null,
        subject: null,
        step: 'years'
      };
    }
    if (sectionHasEducator(state.section)) {
      return {
        ...state,
        selectedSource: null,
        semester: null,
        subject: null,
        step: 'sources'
      };
    }
    return null;
  }

  if (state.step === 'years') {
    if (sectionHasEducator(state.section)) {
      return {
        ...state,
        selectedSource: null,
        browseYear: null,
        semester: null,
        subject: null,
        step: 'sources'
      };
    }
    return null;
  }

  return null;
}
