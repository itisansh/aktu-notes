import { Types } from 'mongoose';
import { InputError } from './errors.js';

const SOURCE_QUERY_KEYS = new Set(['type', 'branch', 'year', 'semester', 'syllabusVersion', 'subjectId', 'includeAll']);
const SUBJECT_QUERY_KEYS = new Set(['q', 'branch', 'year', 'semester', 'syllabusVersion', 'programme', 'type', 'source', 'page', 'limit']);
const MATERIAL_QUERY_KEYS = new Set([...SUBJECT_QUERY_KEYS, 'subjectId', 'noteStyle']);
const MATERIAL_TYPES = new Set(['notes', 'handwritten', 'pyq', 'syllabus']);

const text = (value, max = 100) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new InputError('Invalid filter value');
  }
  return value.trim();
};

const materialTypeFilter = (value) => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new InputError('Invalid material type');
  }
  const parts = Array.from(
    new Set(
      value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    )
  );
  if (parts.length === 0 || parts.some((item) => !MATERIAL_TYPES.has(item))) {
    throw new InputError('Invalid material type');
  }
  return parts.length === 1 ? parts[0] : { $in: parts };
};

const ONE_SHOT_TOKEN_RE = /(?:^|[\s_.:()\[\]-])one[\s_-]*shot(?=$|[\s_.:()\[\]-])/gi;
const HANDWRITTEN_TITLE_RE = /(?:^|[\s_.:()\[\]-])handwritten(?=$|[\s_.:()\[\]-])/i;
const EXACT_ONE_SHOT_RE = /^one[\s_-]*shot$/i;
const EXACT_HANDWRITTEN_RE = /^handwritten$/i;

/**
 * Parses search text so explicit style keywords ("one-shot", "handwritten") match accurately
 * without MongoDB $text treating hyphens as negation or returning false positives on "one".
 */
export function parseCatalogueSearch(raw) {
  const trimmed = text(raw, 120);
  if (EXACT_ONE_SHOT_RE.test(trimmed)) {
    return { kind: 'one-shot', textSearch: null, titleRegex: null };
  }
  if (EXACT_HANDWRITTEN_RE.test(trimmed)) {
    return { kind: 'handwritten', textSearch: null, titleRegex: HANDWRITTEN_TITLE_RE };
  }
  if (ONE_SHOT_TOKEN_RE.test(trimmed)) {
    ONE_SHOT_TOKEN_RE.lastIndex = 0;
    const remainder = trimmed.replace(ONE_SHOT_TOKEN_RE, ' ').replace(/\s+/g, ' ').trim();
    return {
      kind: 'one-shot',
      textSearch: remainder || null,
      titleRegex: null
    };
  }
  return { kind: 'text', textSearch: trimmed, titleRegex: null };
}

function applyStyleOrTextSearch(searchSpec, filter, { includeText = true } = {}) {
  if (searchSpec.kind === 'handwritten') {
    filter.$or = [{ type: 'handwritten' }, { title: searchSpec.titleRegex }];
    return;
  }
  if (searchSpec.kind === 'one-shot') {
    filter.isOneShot = true;
    if (includeText && searchSpec.textSearch) filter.$text = { $search: searchSpec.textSearch };
    return;
  }
  if (searchSpec.titleRegex) filter.title = searchSpec.titleRegex;
  if (includeText && searchSpec.textSearch) filter.$text = { $search: searchSpec.textSearch };
}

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
  if (query.programme !== undefined && filter.status === undefined) {
    filter.programme = text(query.programme, 100);
  }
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
  if (query.q !== undefined) {
    const searchSpec = parseCatalogueSearch(query.q);
    if (materials) {
      applyStyleOrTextSearch(searchSpec, filter);
    } else if (searchSpec.textSearch) {
      filter.$text = { $search: searchSpec.textSearch };
    }
  }

  if (materials) {
    if (query.subjectId !== undefined) filter.subjectId = objectId(query.subjectId);
    if (query.type !== undefined) filter.type = materialTypeFilter(query.type);
    if (query.source !== undefined) filter.source = text(query.source, 200);
  } else {
    if (query.type !== undefined) materialTypeFilter(query.type);
    if (query.source !== undefined) text(query.source, 200);
  }

  if (materials && query.noteStyle !== undefined) {
    if (query.noteStyle !== 'one-shot' && query.noteStyle !== 'handwritten') throw new InputError('Invalid note style');
    const styleClause = query.noteStyle === 'handwritten'
      ? { $or: [{ type: 'handwritten' }, { title: HANDWRITTEN_TITLE_RE }] }
      : { isOneShot: true };
    filter.$and = [
      ...(filter.$and || []),
      { type: { $in: ['notes', 'handwritten'] } },
      styleClause
    ];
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
  const searchSpec = query.q !== undefined ? parseCatalogueSearch(query.q) : null;
  const hasStyleSearch = Boolean(searchSpec && searchSpec.kind !== 'text');
  if (query.type === undefined && query.source === undefined && !hasStyleSearch) return null;
  const filter = { status: 'published' };
  applyCurriculumFilters(query, filter);
  if (query.type !== undefined) filter.type = materialTypeFilter(query.type);
  if (query.source !== undefined) filter.source = text(query.source, 200);
  if (hasStyleSearch && searchSpec) {
    applyStyleOrTextSearch(searchSpec, filter, { includeText: false });
  }
  return filter;
}

/**
 * Parses and validates the optional includeAll flag for /api/sources queries.
 */
export function isIncludeAllSources(query = {}) {
  if (query?.includeAll === undefined) return false;
  if (typeof query.includeAll === 'boolean') return query.includeAll;
  if (typeof query.includeAll === 'string') {
    const normalized = query.includeAll.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  throw new InputError('Invalid filter value');
}

/**
 * Parses and validates /api/sources query parameters into a published Material filter.
 */
export function sourcesQuery(query = {}) {
  assertAllowedKeys(query, SOURCE_QUERY_KEYS);
  isIncludeAllSources(query);
  const filter = { status: 'published' };
  applyCurriculumFilters(query, filter);
  if (query.type !== undefined) filter.type = materialTypeFilter(query.type);
  if (query.subjectId !== undefined) filter.subjectId = objectId(query.subjectId);
  return filter;
}
