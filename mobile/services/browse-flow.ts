import { isHandwrittenMaterial, isOneShotMaterial } from './material-labels.ts';
import type { AcademicYear } from './theme';
import type { Material, SourceSummary, Subject } from './types';

export type MaterialSection = 'notes' | 'handwritten' | 'pyq' | 'syllabus';
export type BrowseStep = 'sources' | 'years' | 'subjects' | 'materials';
export type NotesStyleFilter = 'all' | 'unit' | 'one-shot' | 'handwritten';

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
    { source: 'Multi Atoms', subtitle: 'Comprehensive AKTU unit notes', color: '#D97706' },
    { source: 'Core Concepts', subtitle: 'Concise revision notes', color: '#16A34A' },
    { source: 'Bitwise Learning', subtitle: 'Unit-wise notes & MLT', color: '#0284C7' }
  ],
  handwritten: [
    { source: 'Multi Atoms', subtitle: 'Handwritten unit notes', color: '#D97706' },
    { source: 'Core Concepts', subtitle: 'Handwritten revision notes', color: '#16A34A' },
    { source: 'Bitwise Learning', subtitle: 'Handwritten notes & MLT', color: '#0284C7' }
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

const YEAR_KEYS: AcademicYear[] = ['1', '2', '3', '4'];

/**
 * Combines educator source summaries across Notes and Handwritten sections so Browse -> Notes
 * surfaces typed, one-shot, and handwritten note counts together per educator.
 */
export function combineSourceSummaries(
  primary: SourceSummary[],
  secondary: SourceSummary[]
): SourceSummary[] {
  const merged = new Map<string, SourceSummary>();

  for (const item of [...primary, ...secondary]) {
    const key = item.source.toLowerCase();
    const existing = merged.get(key);
    if (!existing) {
      const years = EMPTY_YEARS();
      for (const yr of YEAR_KEYS) {
        years[yr] = {
          materials: item.years[yr]?.materials ?? 0,
          subjects: item.years[yr]?.subjects ?? 0
        };
      }
      merged.set(key, {
        source: item.source,
        materialCount: item.materialCount,
        subjectCount: item.subjectCount,
        years
      });
      continue;
    }

    existing.materialCount += item.materialCount;
    existing.subjectCount = Math.max(existing.subjectCount, item.subjectCount);
    for (const yr of YEAR_KEYS) {
      const next = item.years[yr];
      if (!next) continue;
      existing.years[yr] = {
        materials: existing.years[yr].materials + next.materials,
        subjects: Math.max(existing.years[yr].subjects, next.subjects)
      };
    }
  }

  return Array.from(merged.values()).sort(
    (a, b) => b.materialCount - a.materialCount || a.source.localeCompare(b.source)
  );
}

/**
 * Deduplicates and merges subject lists from parallel catalogue queries, summing material counts.
 */
export function mergeSubjectLists(primary: Subject[], secondary: Subject[]): Subject[] {
  const byId = new Map<string, Subject>();
  for (const item of [...primary, ...secondary]) {
    const existing = byId.get(item._id);
    if (!existing) {
      byId.set(item._id, { ...item });
      continue;
    }
    const count = (existing.materialCount ?? 0) + (item.materialCount ?? 0);
    byId.set(item._id, {
      ...existing,
      materialCount: existing.materialCount !== undefined || item.materialCount !== undefined ? count : undefined
    });
  }
  return Array.from(byId.values()).sort(
    (a, b) => a.semester - b.semester || a.name.localeCompare(b.name)
  );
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
 * Filters study materials by note style (all, regular unit notes, one-shot, or handwritten).
 */
export function filterNotesByStyle(items: Material[], style: NotesStyleFilter): Material[] {
  if (style === 'all') return items;
  if (style === 'one-shot') return items.filter((item) => isOneShotMaterial(item));
  if (style === 'handwritten') return items.filter((item) => isHandwrittenMaterial(item));
  return items.filter(
    (item) => item.type === 'notes' && !isOneShotMaterial(item) && !isHandwrittenMaterial(item)
  );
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

export type BrowseFlowState = {
  section: MaterialSection | null;
  step: BrowseStep;
  selectedSource: string | null;
  browseYear: AcademicYear | 'all' | null;
  enteredViaYearList: boolean;
  fromDashboardHit?: boolean;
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
