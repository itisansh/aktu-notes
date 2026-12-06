import { Types } from 'mongoose';
import { InputError } from './errors.js';

const SOURCE_QUERY_KEYS = new Set(['type', 'branch', 'year', 'semester', 'syllabusVersion']);
const SUBJECT_QUERY_KEYS = new Set(['q', 'branch', 'year', 'semester', 'syllabusVersion', 'type', 'source', 'page', 'limit']);
const MATERIAL_QUERY_KEYS = new Set([...SUBJECT_QUERY_KEYS, 'subjectId']);
const MATERIAL_TYPES = new Set(['notes', 'handwritten', 'pyq', 'syllabus']);

const text = (value, max = 100) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new InputError('Invalid filter value');
  }
  return value.trim();
};

const materialType = (value) => {
  if (!MATERIAL_TYPES.has(value)) {
    throw new InputError('Invalid material type');
  }
  return value;
};

const positiveInt = (value, max, fallback) => {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw new InputError('Invalid numeric filter');
  }
  const parsed = Number(value);
  if (parsed < 1 || parsed > max) {
    throw new InputError('Invalid numeric filter');
  }
  return parsed;
};

function assertPlainQuery(query) {
  if (!query || typeof query !== 'object' || Array.isArray(query)) {
    throw new InputError('Invalid filter value');
  }
  return query;
}

function assertAllowedKeys(query, allowed) {
  assertPlainQuery(query);
  for (const key of Object.keys(query)) {
    if (!allowed.has(key)) throw new InputError('Unknown filter');
  }
}

function applyCurriculumFilters(query, filter) {
  if (query.branch !== undefined) filter.branches = text(query.branch).toUpperCase();
  if (query.semester !== undefined) filter.semester = positiveInt(query.semester, 8);
  if (query.year !== undefined) {
    const year = positiveInt(query.year, 4);
    const semesters = [year * 2 - 1, year * 2];
    if (filter.semester && !semesters.includes(filter.semester)) {
      throw new InputError('Semester does not belong to selected year');
    }
    if (!filter.semester) filter.semester = { $in: semesters };
  }
  if (query.syllabusVersion !== undefined) filter.syllabusVersion = text(query.syllabusVersion);
}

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
export function catalogueQuery(query = {}, materials = false) {
  assertAllowedKeys(query, materials ? MATERIAL_QUERY_KEYS : SUBJECT_QUERY_KEYS);

  const filter = materials ? { status: 'published' } : {};
  applyCurriculumFilters(query, filter);
  if (query.q !== undefined) filter.$text = { $search: text(query.q, 120) };

  if (materials) {
    if (query.subjectId !== undefined) filter.subjectId = objectId(query.subjectId);
    if (query.type !== undefined) filter.type = materialType(query.type);
    if (query.source !== undefined) filter.source = text(query.source, 200);
  } else {
    if (query.type !== undefined) materialType(query.type);
    if (query.source !== undefined) text(query.source, 200);
  }

  return {
    filter,
    page: positiveInt(query.page, 1000, 1),
    limit: positiveInt(query.limit, 50, 20)
  };
}

/**
 * Extracts a published Material filter when subject queries are scoped by material type or educator.
 */
export function subjectMaterialScope(query = {}) {
  assertPlainQuery(query);
  if (query.type === undefined && query.source === undefined) return null;
  const filter = { status: 'published' };
  applyCurriculumFilters(query, filter);
  if (query.type !== undefined) filter.type = materialType(query.type);
  if (query.source !== undefined) filter.source = text(query.source, 200);
  return filter;
}

/**
 * Parses and validates /api/sources query parameters into a published Material filter.
 */
export function sourcesQuery(query = {}) {
  assertAllowedKeys(query, SOURCE_QUERY_KEYS);
  const filter = { status: 'published' };
  applyCurriculumFilters(query, filter);
  if (query.type !== undefined) filter.type = materialType(query.type);
  return filter;
}
