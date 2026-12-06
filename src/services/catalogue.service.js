import { Types } from 'mongoose';
import { getSubjectModel, subjectPublicProjection } from '../models/subject.model.js';
import { getMaterialModel, materialPublicProjection } from '../models/material.model.js';
import { catalogueQuery, objectId, sourcesQuery, subjectMaterialScope } from '../utils/catalogueQuery.js';

export function isGuestFreeMaterial(material) {
  if (!material || material.status !== 'published') return false;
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

  async function paginate(Model, filter, projection, page, limit) {
    const [items, total] = await Promise.all([
      Model.find(filter).select(projection).sort({ _id: 1 })
        .skip((page - 1) * limit).limit(limit).lean(),
      Model.countDocuments(filter)
    ]);
    return { items, total, page, limit };
  }

  return {
    async listSources(query) {
      const filter = sourcesQuery(query);
      const rows = await Material.find(filter)
        .select({ source: 1, subjectId: 1, semester: 1 })
        .lean();

      const bySource = new Map();
      for (const row of rows) {
        const source = typeof row.source === 'string' ? row.source.trim() : '';
        if (!source) continue;
        let bucket = bySource.get(source);
        if (!bucket) {
          bucket = {
            source,
            materialCount: 0,
            subjectIds: new Set(),
            years: {
              1: { materials: 0, subjectIds: new Set() },
              2: { materials: 0, subjectIds: new Set() },
              3: { materials: 0, subjectIds: new Set() },
              4: { materials: 0, subjectIds: new Set() }
            }
          };
          bySource.set(source, bucket);
        }
        bucket.materialCount += 1;
        const subjectKey = row.subjectId ? String(row.subjectId) : null;
        if (subjectKey) bucket.subjectIds.add(subjectKey);

        const year = semesterToYear(row.semester);
        if (year) {
          bucket.years[year].materials += 1;
          if (subjectKey) bucket.years[year].subjectIds.add(subjectKey);
        }
      }

      const items = Array.from(bySource.values())
        .map(bucket => ({
          source: bucket.source,
          materialCount: bucket.materialCount,
          subjectCount: bucket.subjectIds.size,
          years: {
            1: { materials: bucket.years[1].materials, subjects: bucket.years[1].subjectIds.size },
            2: { materials: bucket.years[2].materials, subjects: bucket.years[2].subjectIds.size },
            3: { materials: bucket.years[3].materials, subjects: bucket.years[3].subjectIds.size },
            4: { materials: bucket.years[4].materials, subjects: bucket.years[4].subjectIds.size }
          }
        }))
        .sort((a, b) => b.materialCount - a.materialCount || a.source.localeCompare(b.source));

      return { items };
    },
    async listSubjects(query) {
      const { filter, page, limit } = catalogueQuery(query);
      const materialScope = subjectMaterialScope(query);
      if (!materialScope) {
        return paginate(Subject, filter, subjectPublicProjection, page, limit);
      }

      const matchingMaterials = await Material.find(materialScope)
        .select({ subjectId: 1 })
        .lean();
      const countsBySubject = new Map();
      const uniqueIds = [];
      for (const item of matchingMaterials) {
        if (!item.subjectId) continue;
        const key = String(item.subjectId);
        if (!countsBySubject.has(key)) {
          countsBySubject.set(key, 1);
          uniqueIds.push(Types.ObjectId.isValid(key) ? new Types.ObjectId(key) : item.subjectId);
        } else {
          countsBySubject.set(key, countsBySubject.get(key) + 1);
        }
      }

      if (uniqueIds.length === 0) {
        return { items: [], total: 0, page, limit };
      }

      const scopedFilter = { ...filter, _id: { $in: uniqueIds } };
      const result = await paginate(Subject, scopedFilter, subjectPublicProjection, page, limit);
      return {
        ...result,
        items: result.items.map(subject => ({
          ...subject,
          materialCount: countsBySubject.get(String(subject._id)) || 0
        }))
      };
    },
    async getSubjectById(id) {
      return Subject.findById(objectId(id)).select(subjectPublicProjection).lean();
    },
    async listMaterials(query) {
      // Public requests can only see published materials.
      const { filter, page, limit } = catalogueQuery(query, true);
      return paginate(Material, filter, materialPublicProjection, page, limit);
    },
    async getMaterialById(id) {
      return Material.findOne({ _id: objectId(id), status: 'published' })
        .select(materialPublicProjection).lean();
    },
    async getMaterialFile(id) {
      // Internal file lookup. Public catalogue responses never include disk paths.
      return Material.findOne({ _id: objectId(id), status: 'published' })
        .select({ filePath: 1, contentHash: 1, type: 1, unit: 1, status: 1 }).lean();
    }
  };
}
