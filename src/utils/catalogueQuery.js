import { Types } from 'mongoose';
import { InputError } from './errors.js';

const text = (value, max = 100) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new InputError('Invalid filter value');
  }
  return value.trim();
};

/**
 * Validates a 24-character hex string and converts it to a MongoDB ObjectId.
 */
export function objectId(value) {
  if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) {
    throw new InputError('Invalid document ID');
  }
  return new Types.ObjectId(value);
}

/**
 * Parses and validates catalogue list query parameters into a MongoDB filter and pagination options.
 */
export function catalogueQuery(query, materials = false) {
  const allowed = ['q', 'branch', 'year', 'semester', 'syllabusVersion', 'page', 'limit', ...(materials ? ['subjectId', 'type'] : [])];
  for (const key of Object.keys(query)) {
    if (!allowed.includes(key)) throw new InputError('Unknown filter');
  }

  const number = (value, fallback, max) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^\d+$/.test(value) || Number(value) < 1 || Number(value) > max) {
      throw new InputError('Invalid numeric filter');
    }
    return Number(value);
  };

  const filter = materials ? { status: 'published' } : {};
  if (query.branch !== undefined) filter.branches = text(query.branch).toUpperCase();
  if (query.semester !== undefined) filter.semester = number(query.semester, 1, 8);
  if (query.year !== undefined) {
    const year = number(query.year, 1, 4);
    const semesters = [year * 2 - 1, year * 2];
    if (filter.semester && !semesters.includes(filter.semester)) throw new InputError('Semester does not belong to selected year');
    if (!filter.semester) filter.semester = { $in: semesters };
  }
  if (query.syllabusVersion !== undefined) filter.syllabusVersion = text(query.syllabusVersion);
  if (query.q !== undefined) filter.$text = { $search: text(query.q, 120) };
  if (query.subjectId !== undefined) filter.subjectId = objectId(query.subjectId);
  if (query.type !== undefined) {
    if (!['notes', 'handwritten', 'pyq', 'syllabus'].includes(query.type)) {
      throw new InputError('Invalid material type');
    }
    filter.type = query.type;
  }

  return {
    filter,
    page: number(query.page, 1, 1000),
    limit: number(query.limit, 20, 50)
  };
}
