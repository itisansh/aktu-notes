import { isHandwrittenMaterial, isOneShotMaterial } from './material-labels.ts';
import type { AcademicYear } from './theme';
import type { Material, SourceSummary, Subject } from './types';

// The source list is already ranked by the active year's note count.
export function educatorPreview(cards: EducatorCardItem[], expanded: boolean, year?: AcademicYear | null) {
  let ranked = cards;
  if (year === '3') {
    const index = cards.findIndex(card => card.source.trim().toLowerCase() === 'bitwise learning');
    if (index > 2) {
      ranked = cards.slice();
      ranked.splice(2, 0, ...ranked.splice(index, 1));
    }
  }
  const limit = 4;
  const hasMoreEducators = cards.length > limit;
  return {
    hasMoreEducators,
    visibleEducators: hasMoreEducators && !expanded ? ranked.slice(0, limit) : ranked
  };
}

export type MaterialSection = 'notes' | 'handwritten' | 'pyq' | 'syllabus';
export type BrowseStep = 'sources' | 'years' | 'subjects' | 'subject-sources' | 'materials';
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

const EDUCATOR_PRESETS: Partial<Record<MaterialSection, EducatorPreset[]>> = {
  notes: [
    { source: 'Multi Atoms', subtitle: 'All available notes, grouped by subject', color: '#D97706' },
    { source: 'Core Concepts', subtitle: 'All available notes, grouped by subject', color: '#16A34A' },
    { source: 'Bitwise Learning', subtitle: 'All available notes, grouped by subject', color: '#0284C7' },
    { source: 'Gateway Classes', subtitle: 'All available notes, grouped by subject', color: '#2563EB' },
    { source: 'EduShine', subtitle: 'All available notes, grouped by subject', color: '#7C3AED' },
    { source: 'I Tech World', subtitle: 'All available notes, grouped by subject', color: '#0D9488' },
    { source: 'NotesGallery', subtitle: 'All available notes, grouped by subject', color: '#E11D48' },
    { source: 'EIOV', subtitle: 'All available notes, grouped by subject', color: '#4F46E5' },
    { source: 'AKTutor', subtitle: 'All available notes, grouped by subject', color: '#DC2626' },
    { source: 'Code Like Lily', subtitle: 'Curated unit notes, grouped by subject', color: '#EA580C' },
    { source: 'Brevi Learning', subtitle: 'Concise study notes, grouped by subject', color: '#C026D3' }
  ],
  handwritten: [
    { source: 'Multi Atoms', subtitle: 'Browse handwritten notes by subject', color: '#D97706' },
    { source: 'Core Concepts', subtitle: 'Browse handwritten notes by subject', color: '#16A34A' },
    { source: 'Bitwise Learning', subtitle: 'Browse handwritten notes by subject', color: '#0284C7' },
    { source: 'EduShine', subtitle: 'Browse handwritten notes by subject', color: '#7C3AED' },
    { source: 'Gateway Classes', subtitle: 'Browse handwritten notes by subject', color: '#2563EB' },
    { source: 'Brevi Learning', subtitle: 'Browse handwritten notes by subject', color: '#C026D3' },
    { source: 'I Tech World', subtitle: 'Browse handwritten notes by subject', color: '#0D9488' },
    { source: 'Code Like Lily', subtitle: 'Browse handwritten notes by subject', color: '#EA580C' },
    { source: 'NotesGallery', subtitle: 'Browse handwritten notes by subject', color: '#E11D48' },
    { source: 'EIOV', subtitle: 'Browse handwritten notes by subject', color: '#4F46E5' },
    { source: 'AKTutor', subtitle: 'Browse handwritten notes by subject', color: '#DC2626' }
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
 * Merges educator presets (color/subtitle) with live API source summaries,
 * keeping only educators that actually have >= 1 material (optionally scoped to an academic year).
 */
export function mergeEducatorSources(
  section: MaterialSection | null,
  apiSources: SourceSummary[],
  year?: AcademicYear | 'all' | '' | null
): EducatorCardItem[] {
  const presets = (section && EDUCATOR_PRESETS[section]) || [];
  const presetByName = new Map<string, EducatorPreset>();
  for (const preset of presets) {
    presetByName.set(preset.source.toLowerCase(), preset);
  }

  const scopedYear = year === '1' || year === '2' || year === '3' || year === '4' ? year : null;
  const seen = new Set<string>();
  const result: EducatorCardItem[] = [];
  let extraIdx = 0;

  for (const item of apiSources) {
    const key = item.source.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    const yearBucket = scopedYear ? item.years?.[scopedYear] : null;
    const activeMaterials = scopedYear ? (yearBucket?.materials ?? 0) : item.materialCount;
    const activeSubjects = scopedYear ? (yearBucket?.subjects ?? 0) : item.subjectCount;
    if (activeMaterials <= 0) continue;

    seen.add(key);
    const preset = presetByName.get(key);
    result.push({
      ...item,
      materialCount: activeMaterials,
      subjectCount: activeSubjects,
      subtitle: preset?.subtitle || 'Uploaded study materials',
      color: preset?.color || EXTRA_COLORS[extraIdx++ % EXTRA_COLORS.length]
    });
  }

  result.sort(
    (a, b) =>
      b.materialCount - a.materialCount ||
      b.subjectCount - a.subjectCount ||
      a.source.localeCompare(b.source)
  );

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
  enteredViaSubjectBrowse?: boolean;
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
    enteredViaSubjectBrowse: false,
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
 * so the user picks Subject -> Educators -> Notes.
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
    enteredViaSubjectBrowse: true,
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
    enteredViaSubjectBrowse: false,
    semester: null,
    subject: null,
    step: hasYear ? 'subjects' : 'years'
  };
}

/**
 * Transitions Browse state after choosing a subject from the Subject list.
 * In Browse-by-Subject notes flow, opens dynamic Educators for that subject before Materials.
 */
export function selectBrowseSubject(
  state: BrowseFlowState,
  subject: Subject
): BrowseFlowState {
  const showSubjectEducators =
    Boolean(state.enteredViaSubjectBrowse) &&
    !state.selectedSource &&
    (!state.section || sectionHasEducator(state.section));
  return {
    ...state,
    subject,
    step: showSubjectEducators ? 'subject-sources' : 'materials'
  };
}

/**
 * Transitions Browse state from Subject-Educators to Materials for that Subject + Educator.
 */
export function selectSubjectEducator(
  state: BrowseFlowState,
  source: string | null
): BrowseFlowState {
  return {
    ...state,
    selectedSource: source,
    step: 'materials'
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
    if (state.enteredViaSubjectBrowse && (!state.section || sectionHasEducator(state.section))) {
      return {
        ...state,
        selectedSource: null,
        step: 'subject-sources'
      };
    }
    return {
      ...state,
      subject: null,
      step: 'subjects'
    };
  }

  if (state.step === 'subject-sources') {
    return {
      ...state,
      selectedSource: null,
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
