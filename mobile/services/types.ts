export type Subject = {
  _id: string; name: string; code: string; branches: string[]; semester: number; syllabusVersion: string;
  shortName?: string; aliases?: readonly string[]; materialCount?: number;
};
export type SourceYearStats = {
  materials: number;
  subjects: number;
};
export type SourceSummary = {
  source: string;
  materialCount: number;
  subjectCount: number;
  years: Record<'1' | '2' | '3' | '4', SourceYearStats>;
};
export type Material = {
  _id: string; title: string; subjectId: string; source: string;
  type: 'notes' | 'handwritten' | 'pyq' | 'syllabus'; branches: string[]; semester: number; syllabusVersion: string;
  contentHash?: string; size?: number; pageCount?: number; unit?: string; examSession?: string;
  paperCode?: string; examParity?: 'Odd' | 'Even'; createdAt?: string;
  guestAccessible?: boolean; subjectName?: string; subjectCode?: string; isOneShot?: boolean;
};
export type ReadableMaterial = Material & { contentHash: string; size: number; pageCount: number };
export type LocalDocument = { material: ReadableMaterial; offline: boolean; page: number; lastRead: number; bookmarkCount: number };
export type CataloguePage<T> = { items: T[]; total: number; page: number; limit: number };
export class LibraryError extends Error {}

// Legacy shared owner is accepted only for migration/cleanup. New sessions get unique IDs.
export const GUEST_ACCOUNT_ID = 'guest';
export function isGuestAccountId(value: string): boolean {
  return value === GUEST_ACCOUNT_ID || /^guest-[a-f0-9]{32}$/.test(value);
}

export function isGuestFreeMaterial(material: Pick<Material, 'type' | 'unit' | 'guestAccessible'>): boolean {
  if (material.type === 'pyq') return material.guestAccessible === true;
  if (material.type === 'syllabus') return true;
  if (material.type !== 'notes' && material.type !== 'handwritten') return false;
  return /^(?:unit[\s_-]*)?1$|^u1$/i.test(String(material.unit || '').trim());
}

export function accountId(value: string): string {
  if (isGuestAccountId(value)) return value;
  if (!/^[a-f\d]{24}$/i.test(value)) throw new LibraryError('Your account could not be verified. Please sign in again.');
  return value.toLowerCase();
}
export function readableMaterial(value: Material): ReadableMaterial {
  if (!/^[a-f\d]{24}$/i.test(value._id) || !/^[a-f\d]{64}$/.test(value.contentHash || '') ||
      !Number.isInteger(value.size) || value.size! < 1 || value.size! > 25 * 1024 * 1024 ||
      !Number.isInteger(value.pageCount) || value.pageCount! < 1 || value.pageCount! > 2000 ||
      typeof value.title !== 'string' || !value.title.trim()) {
    throw new LibraryError('This PDF is not ready yet. Please try another material.');
  }
  return value as ReadableMaterial;
}
export function documentName(material: ReadableMaterial): string {
  const checked = readableMaterial(material);
  return `${checked._id}-${checked.contentHash}.pdf`;
}
export function displaySize(size = 0): string {
  return size < 1024 * 1024 ? `${Math.ceil(size / 1024)} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;
}
