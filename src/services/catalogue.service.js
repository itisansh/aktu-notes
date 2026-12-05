import { SUBJECT_COLLECTION, subjectPublicProjection } from '../models/subject.model.js';
import { MATERIAL_COLLECTION, materialPublicProjection } from '../models/material.model.js';
import { catalogueQuery, objectId } from '../utils/catalogueQuery.js';

const RESOURCES = {
  subjects: {
    collectionName: SUBJECT_COLLECTION,
    projection: subjectPublicProjection,
    isMaterials: false
  },
  materials: {
    collectionName: MATERIAL_COLLECTION,
    projection: materialPublicProjection,
    isMaterials: true
  }
};

/**
 * Creates database query operations for the public subjects and materials catalogue.
 */
export function createCatalogueService(db) {
  const listResource = async (resource, rawQuery) => {
    const { filter, page, limit } = catalogueQuery(rawQuery, resource.isMaterials);
    const collection = db.collection(resource.collectionName);
    const [items, total] = await Promise.all([
      collection
        .find(filter, { projection: resource.projection })
        .sort({ _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
      collection.countDocuments(filter)
    ]);
    return { items, total, page, limit };
  };

  const getResourceById = async (resource, id) => {
    const filter = {
      _id: objectId(id),
      ...(resource.isMaterials ? { status: 'published' } : {})
    };
    return db.collection(resource.collectionName).findOne(filter, { projection: resource.projection });
  };

  return {
    listSubjects: (query) => listResource(RESOURCES.subjects, query),
    getSubjectById: (id) => getResourceById(RESOURCES.subjects, id),
    listMaterials: (query) => listResource(RESOURCES.materials, query),
    getMaterialById: (id) => getResourceById(RESOURCES.materials, id)
  };
}
