export type Subject = {
  _id: string; name: string; code: string; branches: string[]; semester: number; syllabusVersion: string;
  materialCount?: number;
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
};
export type ReadableMaterial = Material & { contentHash: string; size: number; pageCount: number };
export type LocalDocument = { material: ReadableMaterial; offline: boolean; page: number; lastRead: number; bookmarkCount: number };
export type CataloguePage<T> = { items: T[]; total: number; page: number; limit: number };
export type AktuResultSemester = {
  semester: string | number;
  sgpa?: string | number;
  result?: string;
  marks?: string;
};
export type AktuResult = {
  rollNumber: string;
  studentName?: string;
  course?: string;
  branch?: string;
  college?: string;
  semesters: AktuResultSemester[];
};
export type ResultsStatus = {
  enabled: boolean;
  underConstruction: boolean;
};
export class LibraryError extends Error {}

export const GUEST_ACCOUNT_ID = 'guest';

export function isGuestFreeMaterial(material: Pick<Material, 'type' | 'unit'>): boolean {
  if (material.type !== 'notes' && material.type !== 'handwritten') return false;
  return /^(?:unit[\s_-]*)?1$|^u1$/i.test(String(material.unit || '').trim());
}

export function accountId(value: string): string {
  if (value === GUEST_ACCOUNT_ID) return GUEST_ACCOUNT_ID;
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
