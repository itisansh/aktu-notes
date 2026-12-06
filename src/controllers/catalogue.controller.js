import { createCatalogueService, isGuestFreeMaterial } from '../services/catalogue.service.js';
import { materialDirectory, resolveMaterialFile } from '../services/material-files.service.js';
import { HttpError } from '../utils/errors.js';

/**
 * Creates Express route handlers for public subject and material endpoints.
 */
export function createCatalogueController(connection, options = {}) {
  const service = createCatalogueService(connection);
  const directory = materialDirectory(options.env);

  const sendList = (fetchList) => async (req, res) => {
    res.json(await fetchList(req.query));
  };

  const sendItem = (fetchItem) => async (req, res) => {
    const item = await fetchItem(req.params.id);
    if (!item) return res.status(404).json({ error: 'Not found' });
    res.json(item);
  };

  return {
    listSources: sendList(service.listSources),
    listSubjects: sendList(service.listSubjects),
    getSubjectById: sendItem(service.getSubjectById),
    listMaterials: sendList(service.listMaterials),
    getMaterialById: sendItem(service.getMaterialById),
    getFile: async (req, res, next) => {
      res.set('Cache-Control', 'no-store');
      const material = await service.getMaterialFile(req.params.id);
      if (!req.user && (!material || !isGuestFreeMaterial(material))) {
        return res.status(401).json({ error: 'Sign in required' });
      }
      if (!material) throw new HttpError(404, 'PDF unavailable');
      const { path } = await resolveMaterialFile(directory, material.filePath);
      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline; filename="study-material.pdf"',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': 'sandbox'
      });
      if (/^[a-f\d]{64}$/.test(material.contentHash || '')) res.set('ETag', `"${material.contentHash}"`);
      res.sendFile(path, { dotfiles: 'deny' }, error => {
        if (!error) return;
        if (res.headersSent) { res.destroy(); return; }
        next(error.status === 404 || error.status === 403 ? new HttpError(404, 'PDF unavailable') : error);
      });
    }
  };
}
