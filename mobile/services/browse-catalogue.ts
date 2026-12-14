import type { CataloguePage, Material, Subject } from './types';
import { sortMaterialsForDisplay } from './browse-flow.ts';
import type { MaterialSection, NotesStyleFilter } from './browse-flow';
export const BROWSE_PAGE_SIZE = 20;
const resolvedSubjects = new Map<string, string>();

export function browsePageBounds(page: number, total: number) {
  const lastPage = Math.max(1, Math.ceil(total / BROWSE_PAGE_SIZE));
  return { lastPage, canGoBack: page > 1, canGoForward: page < lastPage };
}
export function syllabusYearForSemester(semester: number): number | null {
  return Number.isInteger(semester) && semester >= 1 && semester <= 8 ? Math.ceil(semester / 2) : null;
}

export function sortSyllabusMaterials(items: Material[]): Material[] {
  return [...items].sort((a, b) =>
    (syllabusYearForSemester(a.semester) ?? 5) - (syllabusYearForSemester(b.semester) ?? 5) ||
    b.syllabusVersion.localeCompare(a.syllabusVersion) ||
    a.title.localeCompare(b.title)
  );
}
type Query = { q?: string; branch?: string; source?: string; year?: number; semester?: number; type?: MaterialSection | 'notes,handwritten'; page: number; limit: number; subjectId?: string; noteStyle?: 'one-shot' | 'handwritten' };
export interface BrowseCatalogueOptions {
  section: MaterialSection | null; page: number; subjectId?: string;
  q?: string; branch?: string; source?: string; year?: number; semester?: number; style: NotesStyleFilter;
}
export interface BrowseCataloguePort {
  materials(query: Query): Promise<CataloguePage<Material>>;
  subjects(query: Query): Promise<CataloguePage<Subject>>;
}

export async function loadBrowseCatalogue(options: BrowseCatalogueOptions, port: BrowseCataloguePort): Promise<CataloguePage<Subject | Material> & { matchedMaterials?: Material[] }> {
  const { section, page, subjectId, style, ...filters } = options;
  if (section === 'syllabus') {
    const response = await port.materials({ type: 'syllabus', q: filters.q, page, limit: BROWSE_PAGE_SIZE });
    return { ...response, items: sortSyllabusMaterials(response.items) };
  }
  const shared = { ...filters, type: section === 'notes' ? 'notes,handwritten' as const : section ?? undefined, limit: BROWSE_PAGE_SIZE };
  if (subjectId) {
    let resolvedId = subjectId;
    if (subjectId.startsWith('curriculum:')) {
      const [, semester, code, version] = subjectId.split(':');
      const cacheKey = `${subjectId}:${filters.branch || ''}`;
      const cached = resolvedSubjects.get(cacheKey);
      if (cached) resolvedId = cached;
      else {
        const candidates = await port.subjects({ q: code, semester: Number(semester), branch: filters.branch, page: 1, limit: 50 });
        const matches = candidates.items.filter(item => item.code.toUpperCase() === code && item.semester === Number(semester));
        const syllabusVersion = version ? decodeURIComponent(version) : undefined;
        const exact = matches.find(item => item.syllabusVersion === syllabusVersion);
        const subject = exact || matches[0];
        if (!subject) return { items: [], total: 0, page, limit: BROWSE_PAGE_SIZE };
        resolvedId = subject._id;
        if (!version || exact) {
          if (resolvedSubjects.size >= 256) resolvedSubjects.clear();
          resolvedSubjects.set(cacheKey, resolvedId);
        }
      }
    }
    const res = await port.materials({ ...shared, subjectId: resolvedId, page, noteStyle: style === 'all' ? undefined : style });
    return { ...res, items: sortMaterialsForDisplay(res.items) };
  }
  const [subjects, matches] = await Promise.all([
    port.subjects({ ...shared, page }),
    options.q ? port.materials({ ...shared, page }) : Promise.resolve(null)
  ]);
  return {
    ...subjects,
    total: Math.max(subjects.total, matches?.total || 0),
    matchedMaterials: matches?.items ? sortMaterialsForDisplay(matches.items) : []
  };
}
