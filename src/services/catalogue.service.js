import { getSubjectModel, subjectPublicProjection } from '../models/subject.model.js';
import { getMaterialModel, materialPublicProjection } from '../models/material.model.js';
import { catalogueQuery, isIncludeAllSources, objectId, sourcesQuery, subjectMaterialScope } from '../utils/catalogueQuery.js';
import { selectGuestPyqIds } from './guest-pyq-policy.js';

const YEAR_KEYS = ['1', '2', '3', '4'];
const CATALOGUE_CACHE_TTL_MS = 120_000;
const CATALOGUE_CACHE_MAX_ENTRIES = 256;
const LAB_NAME_RE = /\b(?:Lab|Workshop)\b/i;
const NON_THEORY_CODE_RE = /^[A-Z]{2,4}[1-8]5\d[A-Z]?$/i;
const NON_THEORY_NAME_RE =
  /\b(?:Lab|Workshop|Mini Project|Internship Assessment|Project-I+|General Proficiency|Sports and Yoga|NSS|Startup and Entrepreneurial)\b/i;

const catalogueCacheStore = new WeakMap();

function getConnectionCache(connection) {
  if (!connection || typeof connection !== 'object') return null;
  let store = catalogueCacheStore.get(connection);
  if (!store) {
    store = { cache: new Map(), inflight: new Map() };
    catalogueCacheStore.set(connection, store);
  }
  return store;
}

/**
 * Clears cached catalogue responses and in-flight queries after Drive sync writes new records.
 */
export function invalidateCatalogueCache(connection) {
  const store = connection && catalogueCacheStore.get(connection);
  if (store) {
    store.cache.clear();
    store.inflight.clear();
  }
}

function stableCacheKey(prefix, query) {
  if (!query || typeof query !== 'object') return `${prefix}:{}`;
  const entries = Object.entries(query)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `${prefix}:${JSON.stringify(entries)}`;
}

/**
 * Ranks subjects deterministically so Core/BSC/ESC appear on Page 1 ahead of Electives & HSMC/VA.
 */
export function subjectCategoryPriority(subject) {
  const category = String(subject?.category || '').trim().toLowerCase();
  const code = String(subject?.code || '').trim().toUpperCase();
  if (/open\s*elective/.test(category) || /^(?:BOE|KOE)/.test(code)) return 3;
  if (/^(?:hsmc|hs|va|ncmc)$/.test(category) || /mandatory|non-credit/.test(category) ||
      /^(?:BNC|BVE|BCC|AAC|AGP)\d/.test(code) || /^(?:BAS[1-4]0[145]|AAS[12]0[45])$/.test(code)) {
    return 2;
  }
  if (/departmental\s*elective|\belective\b/.test(category) || /^[A-Z]{2,5}0\d{2}[A-Z]?$/.test(code)) {
    return 1;
  }
  return 0;
}

function compareSubjects(a, b) {
  const aHas = (a.materialCount || 0) > 0 ? 1 : 0;
  const bHas = (b.materialCount || 0) > 0 ? 1 : 0;
  if (aHas !== bHas) return bHas - aHas;
  const rankDiff = subjectCategoryPriority(a) - subjectCategoryPriority(b);
  if (rankDiff !== 0) return rankDiff;
  const countDiff = (b.materialCount || 0) - (a.materialCount || 0);
  if (countDiff !== 0) return countDiff;
  const codeDiff = String(a.code || '').localeCompare(String(b.code || ''), undefined, { numeric: true });
  if (codeDiff !== 0) return codeDiff;
  const nameDiff = String(a.name || '').localeCompare(String(b.name || ''), undefined, { numeric: true });
  if (nameDiff !== 0) return nameDiff;
  if (a._id && b._id) {
    const idDiff = String(a._id).localeCompare(String(b._id));
    if (idDiff !== 0) return idDiff;
  }
  return 0;
}

function isLabSubjectDoc(subject) {
  return Boolean(subject && LAB_NAME_RE.test(String(subject.name || '')));
}

function isNonTheorySubjectDoc(subject) {
  if (!subject) return false;
  return (
    NON_THEORY_CODE_RE.test(String(subject.code || '').trim()) ||
    NON_THEORY_NAME_RE.test(String(subject.name || ''))
  );
}

function normalizeSubjectNameKey(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function isGuestFreeMaterial(material) {
  if (!material || material.status !== 'published') return false;
  if (material.type === 'pyq') return material.guestAccessible === true;
  if (material.type === 'syllabus') return true;
  if (material.type !== 'notes' && material.type !== 'handwritten') return false;
  return /^(?:unit[\s_-]*)?1$|^u1$/i.test(String(material.unit || '').trim());
}

/**
 * Resolves minimum subject/material eligibility thresholds for /api/sources based on query scope.
 */
function resolveSourceThreshold(query, options) {
  if (
    options?.minSourceThreshold === false ||
    query?.subjectId !== undefined ||
    isIncludeAllSources(query) ||
    query?.type === 'pyq' ||
    query?.type === 'syllabus'
  ) {
    return null;
  }
  if (options?.minSourceThreshold && typeof options.minSourceThreshold === 'object') {
    return {
      mode: options.minSourceThreshold.mode === 'or' ? 'or' : 'and',
      minSubjects: Number(options.minSourceThreshold.minSubjects) || 1,
      minMaterials: Number(options.minSourceThreshold.minMaterials) || 1
    };
  }
  if (query?.year !== undefined || query?.semester !== undefined) {
    if (query?.type === 'handwritten') {
      return { mode: 'or', minMaterials: 3, minSubjects: 2 };
    }
    return { mode: 'or', minMaterials: 4, minSubjects: 3 };
  }
  if (query?.type === 'handwritten') {
    return { mode: 'and', minSubjects: 3, minMaterials: 6 };
  }
  return { mode: 'and', minSubjects: 5, minMaterials: 10 };
}

function meetsSourceThreshold(item, threshold) {
  if (!threshold) return true;
  const meetsMaterials = item.materialCount >= threshold.minMaterials;
  const meetsSubjects = item.subjectCount >= threshold.minSubjects;
  return threshold.mode === 'or' ? meetsMaterials || meetsSubjects : meetsMaterials && meetsSubjects;
}

function buildSourcesPipeline(matchFilter) {
  const groupStage = {
    _id: '$source',
    materialCount: { $sum: 1 },
    subjectIds: { $addToSet: '$subjectId' }
  };
  const projectStage = {
    _id: 0,
    source: '$_id',
    materialCount: 1,
    subjectCount: { $size: '$subjectIds' }
  };

  for (const yr of YEAR_KEYS) {
    const yearNum = Number(yr);
    const inYear = { $in: ['$semester', [yearNum * 2 - 1, yearNum * 2]] };
    groupStage[`y${yr}Materials`] = { $sum: { $cond: [inYear, 1, 0] } };
    groupStage[`y${yr}Subjects`] = { $addToSet: { $cond: [inYear, '$subjectId', '$$REMOVE'] } };
    projectStage[`y${yr}Materials`] = 1;
    projectStage[`y${yr}Subjects`] = { $size: `$y${yr}Subjects` };
  }

  return [
    { $match: matchFilter },
    { $group: groupStage },
    { $project: projectStage },
    { $sort: { materialCount: -1, subjectCount: -1, source: 1 } }
  ];
}

export function createCatalogueService(connection, options = {}) {
  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);

  async function withGuestAccess(items) {
    const subjectIds = [...new Set(items.filter(item => item.type === 'pyq').map(item => String(item.subjectId)))];
    if (!subjectIds.length) return items;
    const candidates = await Material.find({ status: 'published', type: 'pyq', subjectId: { $in: subjectIds } })
      .select({ subjectId: 1, title: 1, examSession: 1, createdAt: 1, status: 1, type: 1 }).lean();
    const selected = selectGuestPyqIds(candidates);
    return items.map(item => item.type === 'pyq' ? { ...item, guestAccessible: selected.has(String(item._id)) } : item);
  }

  async function expandSameYearPyqSubjectFilter(filter) {
    if (filter?.type !== 'pyq' || !filter?.subjectId || (typeof filter.subjectId === 'object' && !filter.subjectId._bsontype)) {
      return filter;
    }
    const requested = await Subject.findById(filter.subjectId)
      .select({ name: 1, semester: 1, university: 1, programme: 1 })
      .lean();
    if (!requested?.name || !Number.isInteger(requested.semester)) return filter;
    const year = Math.ceil(requested.semester / 2);
    const semPair = [year * 2 - 1, year * 2];
    const targetNameKey = normalizeSubjectNameKey(requested.name);
    const candidates = await Subject.find({
      university: requested.university,
      programme: requested.programme,
      semester: { $in: semPair }
    })
      .select({ _id: 1, name: 1 })
      .lean();
    const siblings = candidates.filter(item => normalizeSubjectNameKey(item.name) === targetNameKey);
    if (siblings.length <= 1) return filter;
    const expanded = { ...filter, subjectId: { $in: siblings.map(s => s._id) } };
    if (typeof filter.semester === 'number' && semPair.includes(filter.semester)) {
      expanded.semester = { $in: semPair };
    }
    return expanded;
  }

  function materialSortSpec(query) {
    const rawType = typeof query?.type === 'string' ? query.type.trim().toLowerCase() : '';
    if (rawType === 'pyq') {
      return { examSession: -1, createdAt: -1, title: -1, _id: -1 };
    }
    if (rawType === 'notes' || rawType === 'handwritten' || rawType === 'notes,handwritten') {
      return { unit: 1, createdAt: -1, _id: 1 };
    }
    return { _id: 1 };
  }

  async function paginate(Model, filter, projection, page, limit, sortSpec = { _id: 1 }) {
    const items = await Model.find(filter).select(projection).sort(sortSpec)
      .skip((page - 1) * limit).limit(limit).lean();
    const canInferTotal = items.length < limit && (page === 1 || items.length > 0);
    const total = canInferTotal
      ? (page - 1) * limit + items.length
      : await Model.countDocuments(filter);
    return { items, total, page, limit };
  }

  async function withCache(prefix, query, producer, ttlMs = CATALOGUE_CACHE_TTL_MS) {
    if (query?.q !== undefined) return producer();
    const store = getConnectionCache(connection);
    if (!store) return producer();
    const key = stableCacheKey(prefix, query);
    const now = Date.now();
    const hit = store.cache.get(key);
    if (hit && hit.expiresAt > now) {
      store.cache.delete(key);
      store.cache.set(key, hit);
      return hit.value;
    }
    if (hit) store.cache.delete(key);
    const pending = store.inflight.get(key);
    if (pending) return pending;
    const promise = Promise.resolve()
      .then(producer)
      .then((value) => {
        if (store.inflight.get(key) === promise) {
          if (store.cache.has(key)) store.cache.delete(key);
          while (store.cache.size >= CATALOGUE_CACHE_MAX_ENTRIES) {
            store.cache.delete(store.cache.keys().next().value);
          }
          store.cache.set(key, { value, expiresAt: Date.now() + ttlMs });
        }
        return value;
      })
      .finally(() => {
        if (store.inflight.get(key) === promise) {
          store.inflight.delete(key);
        }
      });
    store.inflight.set(key, promise);
    return promise;
  }

  return {
    async listSources(query) {
      const filter = sourcesQuery(query);
      const threshold = resolveSourceThreshold(query, options);
      return withCache('sources', query, async () => {
        const matchFilter = { ...filter, source: { $ne: 'AKTU Lab' } };
        const rows = await Material.aggregate(buildSourcesPipeline(matchFilter));

        const mapped = [];
        for (const row of rows) {
          const source = typeof row.source === 'string' ? row.source.trim() : '';
          if (!source || source === 'AKTU Lab') continue;
          mapped.push({
            source,
            materialCount: row.materialCount || 0,
            subjectCount: row.subjectCount || 0,
            years: Object.fromEntries(
              YEAR_KEYS.map(yr => [
                yr,
                {
                  materials: row[`y${yr}Materials`] || 0,
                  subjects: row[`y${yr}Subjects`] || 0
                }
              ])
            )
          });
        }

        const filtered = threshold ? mapped.filter(item => meetsSourceThreshold(item, threshold)) : mapped;
        const items = threshold && filtered.length === 0 && options?.fallbackIfEmpty !== false ? mapped : filtered;

        return { items };
      });
    },
    async listSubjects(query) {
      const { filter, page, limit } = catalogueQuery(query);
      const materialScope = subjectMaterialScope(query ?? {});
      return withCache('subjects', query, async () => {
        if (!materialScope) {
          const hasCurriculumScope = Boolean(
            query?.semester !== undefined || query?.year !== undefined ||
            query?.branch !== undefined || query?.programme !== undefined
          );
          if (hasCurriculumScope) {
            const allSubjects = (await Subject.find(filter).select(subjectPublicProjection).lean())
              .filter(subject => !isNonTheorySubjectDoc(subject));
            if (allSubjects.length === 0) return { items: [], total: 0, page, limit };
            const countRows = await Material.aggregate([
              { $match: { status: 'published', subjectId: { $in: allSubjects.map(item => item._id) } } },
              { $group: { _id: '$subjectId', materialCount: { $sum: 1 } } }
            ]);
            const countsBySubject = new Map(countRows.map(row => [String(row._id), row.materialCount]));
            const sorted = allSubjects
              .map(subject => ({ ...subject, materialCount: countsBySubject.get(String(subject._id)) || 0 }))
              .sort(compareSubjects);
            const start = (page - 1) * limit;
            return { items: sorted.slice(start, start + limit), total: sorted.length, page, limit };
          }

          const result = await paginate(Subject, filter, subjectPublicProjection, page, limit);
          const visibleSubjects = result.items.filter(subject => !isNonTheorySubjectDoc(subject));
          if (visibleSubjects.length === 0) return { ...result, items: [], total: result.items.length > 0 ? 0 : result.total };
          const countRows = await Material.aggregate([
            { $match: { status: 'published', subjectId: { $in: visibleSubjects.map(item => item._id) } } },
            { $group: { _id: '$subjectId', materialCount: { $sum: 1 } } }
          ]);
          const countsBySubject = new Map(countRows.map(row => [String(row._id), row.materialCount]));
          const items = visibleSubjects
            .map(subject => ({
              ...subject,
              materialCount: countsBySubject.get(String(subject._id)) || 0
            }))
            .sort(compareSubjects);
          const excludedCount = result.items.length - visibleSubjects.length;
          return { ...result, items, total: Math.max(items.length, result.total - excludedCount) };
        }

        // For single-semester PYQ browsing, include PYQs from same-named siblings in the other semester of that year.
        if (query?.type === 'pyq' && Number.isInteger(Number(query?.semester))) {
          const requestedSem = Number(query.semester);
          const year = Math.ceil(requestedSem / 2);
          const semPair = [year * 2 - 1, year * 2];
          const yearFilter = { ...filter, semester: { $in: semPair } };
          const yearSubjects = (await Subject.find(yearFilter).select(subjectPublicProjection).sort({ _id: 1 }).lean())
            .filter(subject => !isNonTheorySubjectDoc(subject));
          const semSubjects = yearSubjects.filter(subject => subject.semester === requestedSem);
          if (semSubjects.length > 0) {
            const pyqRows = await Material.aggregate([
              { $match: { ...materialScope, semester: { $in: semPair } } },
              { $group: { _id: '$subjectId', materialCount: { $sum: 1 } } }
            ]);
            const countsById = new Map(pyqRows.map(row => [String(row._id), row.materialCount]));
            const byName = new Map();
            for (const subj of yearSubjects) {
              const key = normalizeSubjectNameKey(subj.name);
              byName.set(key, (byName.get(key) || 0) + (countsById.get(String(subj._id)) || 0));
            }
            const matched = semSubjects
              .map(subj => ({
                ...subj,
                materialCount: byName.get(normalizeSubjectNameKey(subj.name)) || 0
              }))
              .filter(subj => subj.materialCount > 0)
              .sort(compareSubjects);
            const start = (page - 1) * limit;
            return { items: matched.slice(start, start + limit), total: matched.length, page, limit };
          }
        }

        const matchingSubjects = await Subject.find(filter).select({ _id: 1, name: 1, code: 1, category: 1 }).lean();
        const allowedSubjects = matchingSubjects.filter(subject => !isNonTheorySubjectDoc(subject));
        if (allowedSubjects.length === 0) {
          return { items: [], total: 0, page, limit };
        }

        const metaById = new Map(allowedSubjects.map(subj => [String(subj._id), subj]));
        const rows = await Material.aggregate([
          { $match: { ...materialScope, subjectId: { $in: allowedSubjects.map(subject => subject._id) } } },
          { $group: { _id: '$subjectId', materialCount: { $sum: 1 } } },
          { $sort: { materialCount: -1, _id: 1 } }
        ]);

        const validRows = rows
          .filter(row => row._id)
          .sort((a, b) => {
            const metaA = metaById.get(String(a._id)) || {};
            const metaB = metaById.get(String(b._id)) || {};
            return compareSubjects(
              { ...metaA, materialCount: a.materialCount },
              { ...metaB, materialCount: b.materialCount }
            );
          });
        if (validRows.length === 0) {
          return { items: [], total: 0, page, limit };
        }

        const start = (page - 1) * limit;
        const pageRows = validRows.slice(start, start + limit);
        if (pageRows.length === 0) {
          return { items: [], total: validRows.length, page, limit };
        }
        const subjects = await Subject.find({ ...filter, _id: { $in: pageRows.map(row => row._id) } })
          .select(subjectPublicProjection)
          .lean();
        const subjectsById = new Map(subjects.map(subject => [String(subject._id), subject]));
        const items = pageRows
          .map(row => {
            const subject = subjectsById.get(String(row._id));
            return subject ? { ...subject, materialCount: row.materialCount } : null;
          })
          .filter(Boolean);
        return {
          items,
          total: validRows.length,
          page,
          limit
        };
      });
    },
    async listLabs(query) {
      const { filter, limit } = catalogueQuery(query, false);
      return withCache('labs', query, async () => {
        const candidates = await Subject.find(filter).select(subjectPublicProjection).lean();
        const labSubjects = candidates.filter(isLabSubjectDoc);
        if (labSubjects.length === 0) return { items: [] };
        const byId = new Map(labSubjects.map(subject => [String(subject._id), subject]));
        const materials = await Material.find({
          status: 'published',
          subjectId: { $in: labSubjects.map(subject => subject._id) }
        })
          .select(materialPublicProjection)
          .sort({ semester: 1, title: 1, _id: 1 })
          .limit(limit)
          .lean();
        const items = materials.map(item => ({
          ...item,
          subjectName: byId.get(String(item.subjectId))?.name,
          subjectCode: byId.get(String(item.subjectId))?.code
        }));
        return { items };
      }, CATALOGUE_CACHE_TTL_MS);
    },
    async getSubjectById(id) {
      return Subject.findById(objectId(id)).select(subjectPublicProjection).lean();
    },
    async listMaterials(query) {
      // Public requests can only see published materials.
      const { filter, page, limit } = catalogueQuery(query, true);
      const run = async () => {
        const effectiveFilter = await expandSameYearPyqSubjectFilter(filter);
        const result = await paginate(Material, effectiveFilter, materialPublicProjection, page, limit, materialSortSpec(query));
        return { ...result, items: await withGuestAccess(result.items) };
      };
      if (query?.q) return run();
      return withCache('materials', query, run, CATALOGUE_CACHE_TTL_MS);
    },
    async getMaterialById(id) {
      const material = await Material.findOne({ _id: objectId(id), status: 'published' })
        .select(materialPublicProjection).lean();
      return material ? (await withGuestAccess([material]))[0] : null;
    },
    async getMaterialFile(id, options = {}) {
      const { includeGuestAccess = true } = options;
      // Internal file lookup. Public catalogue responses never include disk paths or Drive IDs.
      const material = await Material.findOne({ _id: objectId(id), status: 'published' })
        .select({
          subjectId: 1,
          storageProvider: 1,
          filePath: 1,
          driveFileId: 1,
          contentHash: 1,
          size: 1,
          type: 1,
          unit: 1,
          status: 1,
          pageCount: 1
        }).lean();
      if (!material) return null;
      if (!includeGuestAccess) return material;
      return (await withGuestAccess([material]))[0];
    }
  };
}
