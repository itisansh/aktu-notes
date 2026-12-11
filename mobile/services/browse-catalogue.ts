import type { CataloguePage, Material, Subject } from './types';
import { sortMaterialsForDisplay } from './browse-flow.ts';
import type { MaterialSection, NotesStyleFilter } from './browse-flow';
export const BROWSE_PAGE_SIZE = 20;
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
  const shared = { ...filters, type: section === 'notes' ? 'notes,handwritten' as const : section ?? undefined, limit: BROWSE_PAGE_SIZE };
  if (subjectId) {
    const res = await port.materials({ ...shared, subjectId, page, noteStyle: style === 'all' ? undefined : style });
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
