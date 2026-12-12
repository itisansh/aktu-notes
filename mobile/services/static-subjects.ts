import { SYLLABUS_SUBJECTS } from './syllabus-catalog.ts';
import type { Subject } from './types';

export function staticSubjects(filters: { q?: string; year?: number; semester?: number; branch?: string } = {}): Subject[] {
  const words = (filters.q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return SYLLABUS_SUBJECTS.filter(entry =>
    (!filters.year || Math.ceil(entry.semester / 2) === filters.year) &&
    (!filters.semester || entry.semester === filters.semester) &&
    words.every(word => [entry.code, entry.name, ...(entry.aliases || [])].join(' ').toLowerCase().includes(word))
  ).map(entry => ({
    _id: `curriculum:${entry.semester}:${entry.code}:${encodeURIComponent(entry.syllabusVersion)}`,
    code: entry.code,
    name: entry.name,
    semester: entry.semester,
    syllabusVersion: entry.syllabusVersion,
    branches: ['CSE']
  })).filter(entry => !filters.branch || filters.branch === 'ALL' || entry.branches.includes(filters.branch));
}
