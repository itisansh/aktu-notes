import { sortMaterialsForDisplay } from './browse-flow.ts';
import type { Material } from './types.ts';

export type MaterialDisplaySort = 'default' | 'title' | 'size' | 'pages';

export const MATERIAL_SORT_OPTIONS: ReadonlyArray<{ value: MaterialDisplaySort; label: string }> = [
  { value: 'default', label: 'Default (Unit / Latest)' },
  { value: 'title', label: 'Title A–Z' },
  { value: 'size', label: 'Smallest first' },
  { value: 'pages', label: 'Most pages' }
];

/**
 * Sorts a list of materials for display without altering backend API queries.
 * `'default'` delegates directly to `sortMaterialsForDisplay`.
 */
export function sortMaterialsByMode(items: Material[], mode: MaterialDisplaySort): Material[] {
  if (mode === 'default') return sortMaterialsForDisplay(items);
  const copy = [...items];
  if (mode === 'title') {
    copy.sort((a, b) =>
      String(a.title || '').localeCompare(String(b.title || ''), undefined, {
        numeric: true,
        sensitivity: 'base'
      })
    );
    return copy;
  }
  if (mode === 'size') {
    copy.sort((a, b) => (a.size || 0) - (b.size || 0) || String(a.title || '').localeCompare(String(b.title || '')));
    return copy;
  }
  // mode === 'pages'
  copy.sort((a, b) => (b.pageCount || 0) - (a.pageCount || 0) || String(a.title || '').localeCompare(String(b.title || '')));
  return copy;
}
