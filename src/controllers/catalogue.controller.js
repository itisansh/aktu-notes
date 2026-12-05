import { createCatalogueService } from '../services/catalogue.service.js';

/**
 * Creates Express route handlers for public subject and material endpoints.
 */
export function createCatalogueController(db) {
  const service = createCatalogueService(db);

  const sendList = (fetchList) => async (req, res) => {
    res.json(await fetchList(req.query));
  };

  const sendItem = (fetchItem) => async (req, res) => {
    const item = await fetchItem(req.params.id);
    if (!item) return res.status(404).json({ error: 'Not found' });
    res.json(item);
  };

  return {
    listSubjects: sendList(service.listSubjects),
    getSubjectById: sendItem(service.getSubjectById),
    listMaterials: sendList(service.listMaterials),
    getMaterialById: sendItem(service.getMaterialById)
  };
}
