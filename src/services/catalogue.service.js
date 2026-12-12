import { getSubjectModel, subjectPublicProjection } from '../models/subject.model.js';
import { getMaterialModel, materialPublicProjection } from '../models/material.model.js';
import { catalogueQuery, objectId, sourcesQuery, subjectMaterialScope } from '../utils/catalogueQuery.js';
import { selectGuestPyqIds } from './guest-pyq-policy.js';

const YEAR_KEYS = ['1', '2', '3', '4'];

export function isGuestFreeMaterial(material) {
  if (!material || material.status !== 'published') return false;
  if (material.type === 'pyq') return material.guestAccessible === true;
  if (material.type === 'syllabus') return true;
  if (material.type !== 'notes' && material.type !== 'handwritten') return false;
  return /^(?:unit[\s_-]*)?1$|^u1$/i.test(String(material.unit || '').trim());
}

function semesterToYear(semester) {
  if (!Number.isInteger(semester) || semester < 1 || semester > 8) return null;
  return String(Math.ceil(semester / 2));
}

export function createCatalogueService(connection) {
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

  return {
    async listSources(query) {
      const filter = sourcesQuery(query);
      const rows = await Material.aggregate([
        { $match: filter },
        {
          $group: {
            _id: { source: '$source', semester: '$semester' },
            materialCount: { $sum: 1 },
            subjectIds: { $addToSet: '$subjectId' }
          }
        }
      ]);

      const bySource = new Map();
      for (const row of rows) {
        const source = typeof row._id?.source === 'string' ? row._id.source.trim() : '';
        if (!source) continue;
        let bucket = bySource.get(source);
        if (!bucket) {
          bucket = {
            source,
            materialCount: 0,
            subjectIds: new Set(),
            years: Object.fromEntries(YEAR_KEYS.map(yr => [yr, { materials: 0, subjectIds: new Set() }]))
          };
          bySource.set(source, bucket);
        }
        const count = row.materialCount || 0;
        bucket.materialCount += count;

        const year = semesterToYear(row._id?.semester);
        if (year) bucket.years[year].materials += count;

        for (const subjectId of row.subjectIds || []) {
          if (!subjectId) continue;
          const subjectKey = String(subjectId);
          bucket.subjectIds.add(subjectKey);
          if (year) bucket.years[year].subjectIds.add(subjectKey);
        }
      }

      const items = Array.from(bySource.values(), bucket => ({
        source: bucket.source,
        materialCount: bucket.materialCount,
        subjectCount: bucket.subjectIds.size,
        years: Object.fromEntries(
          YEAR_KEYS.map(yr => [yr, { materials: bucket.years[yr].materials, subjects: bucket.years[yr].subjectIds.size }])
        )
      })).sort((a, b) => b.materialCount - a.materialCount || a.source.localeCompare(b.source));

      return { items };
    },
    async listSubjects(query) {
      const { filter, page, limit } = catalogueQuery(query);
      const materialScope = subjectMaterialScope(query ?? {});
      if (!materialScope) {
        return paginate(Subject, filter, subjectPublicProjection, page, limit);
      }

      const rows = await Material.aggregate([
        { $match: materialScope },
        { $group: { _id: '$subjectId', materialCount: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ]);

      const validRows = [];
      const countsBySubject = new Map();
      for (const row of rows) {
        if (!row._id) continue;
        validRows.push(row);
        countsBySubject.set(String(row._id), row.materialCount);
      }
      if (validRows.length === 0) {
        return { items: [], total: 0, page, limit };
      }

      if (filter.$text) {
        const candidates = await Subject.find(filter).select(subjectPublicProjection).sort({ _id: 1 }).lean();
        const matched = candidates.filter(subject => countsBySubject.has(String(subject._id)));
        const start = (page - 1) * limit;
        const items = matched.slice(start, start + limit).map(subject => ({
          ...subject,
          materialCount: countsBySubject.get(String(subject._id))
        }));
        return { items, total: matched.length, page, limit };
      }

      const start = (page - 1) * limit;
      const pageRows = validRows.slice(start, start + limit);
      if (pageRows.length === 0) {
        return { items: [], total: validRows.length, page, limit };
      }
      const subjects = await Subject.find({ ...filter, _id: { $in: pageRows.map(row => row._id) } })
        .select(subjectPublicProjection)
        .sort({ _id: 1 })
        .lean();
      return {
        items: subjects.map(subject => ({
          ...subject,
          materialCount: countsBySubject.get(String(subject._id)) || 0
        })),
        total: validRows.length,
        page,
        limit
      };
    },
    async getSubjectById(id) {
      return Subject.findById(objectId(id)).select(subjectPublicProjection).lean();
    },
    async listMaterials(query) {
      // Public requests can only see published materials.
      const { filter, page, limit } = catalogueQuery(query, true);
      const result = await paginate(Material, filter, materialPublicProjection, page, limit, materialSortSpec(query));
      return { ...result, items: await withGuestAccess(result.items) };
    },
    async getMaterialById(id) {
      const material = await Material.findOne({ _id: objectId(id), status: 'published' })
        .select(materialPublicProjection).lean();
      return material ? (await withGuestAccess([material]))[0] : null;
    },
    async getMaterialFile(id) {
      // Internal file lookup. Public catalogue responses never include disk paths.
      const material = await Material.findOne({ _id: objectId(id), status: 'published' })
        .select({ subjectId: 1, filePath: 1, contentHash: 1, type: 1, unit: 1, status: 1, pageCount: 1 }).lean();
      return material ? (await withGuestAccess([material]))[0] : null;
    }
  };
}
