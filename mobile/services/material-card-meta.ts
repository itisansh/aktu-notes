export type MaterialStyleBadgeKind = 'one-shot' | 'handwritten' | 'pyq';

export interface MaterialStyleBadge {
  kind: MaterialStyleBadgeKind;
  label: string;
}

export interface ReadingProgressEntry {
  page: number;
  totalPages: number;
  label: string;
}

const ONE_SHOT_TITLE_RE = /(?:^|[\s_.:()\[\]-])one[\s_-]*shot(?=$|[\s_.:()\[\]-])/i;

export function getMaterialStyleBadges(
  material: { type?: string; isOneShot?: boolean; title?: string },
  options: { hidePyqBadge?: boolean } = {}
): MaterialStyleBadge[] {
  const badges: MaterialStyleBadge[] = [];

  if (
    material.isOneShot === true ||
    (material.isOneShot !== false && ONE_SHOT_TITLE_RE.test(String(material.title || '')))
  ) {
    badges.push({ kind: 'one-shot', label: 'ONE SHOT' });
  }

  if (material.type === 'handwritten') {
    badges.push({ kind: 'handwritten', label: 'HANDWRITTEN' });
  } else if (material.type === 'pyq' && !options.hidePyqBadge) {
    badges.push({ kind: 'pyq', label: 'PYQ' });
  }

  return badges.slice(0, 2);
}

export function buildReadingProgressMap(
  recentDocs: Array<{ material: { _id: string; pageCount?: number }; page?: number; lastPage?: number }>
): Map<string, ReadingProgressEntry> {
  const map = new Map<string, ReadingProgressEntry>();

  for (const doc of recentDocs) {
    const id = doc.material?._id;
    const page = doc.page ?? doc.lastPage;
    if (!id || typeof page !== 'number' || !Number.isFinite(page) || page <= 1) {
      continue;
    }
    if (map.has(id)) {
      continue;
    }
    const pageCount = Math.floor(doc.material.pageCount || 0);
    const total = Math.max(page, pageCount);
    const label = total > 0 ? `Page ${page}/${total}` : `Page ${page}`;
    map.set(id, { page, totalPages: total, label });
  }

  return map;
}
