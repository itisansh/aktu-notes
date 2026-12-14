import { createCatalogueService, isGuestFreeMaterial } from '../services/catalogue.service.js';
import { materialDirectory, MAX_PDF_BYTES, resolveMaterialFile } from '../services/material-files.service.js';
import { renderPyqPreview } from '../services/pyq-preview.service.js';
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

  const sendPdf = (exportFile) => async (req, res, next) => {
      res.set('Cache-Control', 'no-store');
      const material = await service.getMaterialFile(req.params.id);
      if (!req.user && !isGuestFreeMaterial(material)) {
        return res.status(401).json({ error: 'Sign in required' });
      }
      if (!material) throw new HttpError(404, 'PDF unavailable');
      if (exportFile && material.type !== 'pyq') {
        return res.status(403).json({ error: 'Only previous-year papers can be exported.' });
      }
      const { path } = await resolveMaterialFile(directory, material.filePath);
      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': exportFile
          ? 'attachment; filename="aktu-question-paper.pdf"'
          : 'inline; filename="study-material.pdf"',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': 'sandbox'
      });
      if (/^[a-f\d]{64}$/.test(material.contentHash || '')) res.set('ETag', `"${material.contentHash}"`);
      res.sendFile(path, { dotfiles: 'deny' }, error => {
        if (!error) return;
        if (res.headersSent) { res.destroy(); return; }
        next(error.status === 404 || error.status === 403 ? new HttpError(404, 'PDF unavailable') : error);
      });
  };

  return {
    listSources: sendList(service.listSources),
    listLabs: sendList(service.listLabs),
    listSubjects: sendList(service.listSubjects),
    getSubjectById: sendItem(service.getSubjectById),
    listMaterials: sendList(service.listMaterials),
    getMaterialById: sendItem(service.getMaterialById),
    getFile: sendPdf(false),
    exportPyq: sendPdf(true),
    previewPyq: async (req, res) => {
      res.set('Cache-Control', 'no-store');
      const page = Number(req.params.page);
      const material = await service.getMaterialFile(req.params.id);
      if (!/^[1-9]\d{0,3}$/.test(req.params.page) || material?.type !== 'pyq' || !Number.isInteger(material.pageCount) ||
          page > material.pageCount || !/^[a-f\d]{64}$/.test(material.contentHash || '') ||
          req.params.version !== material.contentHash) throw new HttpError(404, 'Preview unavailable');
      if (!req.user && !isGuestFreeMaterial(material)) return res.status(401).json({ error: 'Sign in required' });
      const { path, size } = await resolveMaterialFile(directory, material.filePath);
      if (size > MAX_PDF_BYTES) throw new HttpError(404, 'Preview unavailable');
      const image = await renderPyqPreview(path, material.contentHash, page);
      res.set('X-Content-Type-Options', 'nosniff');
      res.type('png').send(image);
    }
  };
}
