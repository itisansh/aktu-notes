import type { AcademicYear } from './theme';
import type { SourceSummary, Subject } from './types';

export type MaterialSection = 'notes' | 'handwritten' | 'pyq' | 'syllabus';
export type BrowseStep = 'sources' | 'years' | 'subjects' | 'materials';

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
