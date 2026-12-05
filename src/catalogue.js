import { ObjectId } from 'mongodb';

export class InputError extends Error {}
const text = (value, max = 100) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new InputError('Invalid filter value');
  return value.trim();
};
export function objectId(value) {
  if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) throw new InputError('Invalid document ID');
  return new ObjectId(value);
}
export function catalogueQuery(query, materials = false) {
  const allowed = ['q', 'branch', 'semester', 'syllabusVersion', 'page', 'limit', ...(materials ? ['subjectId', 'type'] : [])];
  for (const key of Object.keys(query)) if (!allowed.includes(key)) throw new InputError('Unknown filter');
  const number = (value, fallback, max) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^\d+$/.test(value) || Number(value) < 1 || Number(value) > max) throw new InputError('Invalid numeric filter');
    return Number(value);
  };
  const filter = materials ? { status: 'published' } : {};
  if (query.branch !== undefined) filter.branches = text(query.branch).toUpperCase();
  if (query.semester !== undefined) filter.semester = number(query.semester, 1, 8);
  if (query.syllabusVersion !== undefined) filter.syllabusVersion = text(query.syllabusVersion);
  if (query.q !== undefined) filter.$text = { $search: text(query.q, 120) };
  if (query.subjectId !== undefined) filter.subjectId = objectId(query.subjectId);
  if (query.type !== undefined) {
    if (!['notes', 'handwritten', 'pyq'].includes(query.type)) throw new InputError('Invalid material type');
    filter.type = query.type;
  }
  return { filter, page: number(query.page, 1, 1000), limit: number(query.limit, 20, 50) };
}

export function addCatalogueRoutes(app, db) {
  for (const name of ['subjects', 'materials']) {
    const materials = name === 'materials';
    const projection = materials
      ? { title: 1, subjectId: 1, type: 1, branches: 1, semester: 1, syllabusVersion: 1, source: 1, unit: 1, examSession: 1, createdAt: 1 }
      : { name: 1, code: 1, branches: 1, semester: 1, syllabusVersion: 1, university: 1, programme: 1 };
    app.get(`/api/${name}`, async (req, res) => {
      const { filter, page, limit } = catalogueQuery(req.query, materials);
      const collection = db.collection(name);
      const [items, total] = await Promise.all([
        collection.find(filter, { projection }).sort({ _id: 1 }).skip((page - 1) * limit).limit(limit).toArray(),
        collection.countDocuments(filter)
      ]);
      res.json({ items, total, page, limit });
    });
    app.get(`/api/${name}/:id`, async (req, res) => {
      const filter = { _id: objectId(req.params.id), ...(materials ? { status: 'published' } : {}) };
      const item = await db.collection(name).findOne(filter, { projection });
      if (!item) return res.status(404).json({ error: 'Not found' });
      res.json(item);
    });
  }
}
