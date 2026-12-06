import { getSubjectModel, subjectPublicProjection } from '../models/subject.model.js';
import { getMaterialModel, materialPublicProjection } from '../models/material.model.js';
import { catalogueQuery, objectId } from '../utils/catalogueQuery.js';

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
    async listSubjects(query) {
      const { filter, page, limit } = catalogueQuery(query);
      return paginate(Subject, filter, subjectPublicProjection, page, limit);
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
        .select({ filePath: 1, contentHash: 1 }).lean();
    }
  };
}
