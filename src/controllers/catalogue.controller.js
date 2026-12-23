import { pipeline, Readable } from 'node:stream';
import { createCatalogueService, isGuestFreeMaterial } from '../services/catalogue.service.js';
import { createDriveClient, isDriveConfigured } from '../services/gdrive.service.js';
import { materialDirectory, MAX_PDF_BYTES, resolveMaterialFile } from '../services/material-files.service.js';
import { renderPyqPreview } from '../services/pyq-preview.service.js';
import { HttpError } from '../utils/errors.js';

/**
 * Creates Express route handlers for public subject and material endpoints.
 */
export function createCatalogueController(connection, options = {}) {
  const service = createCatalogueService(connection, {
    minSourceThreshold: options.minSourceThreshold,
    fallbackIfEmpty: options.fallbackIfEmpty
  });
  const env = options.env || process.env;
  const driveClient = options.driveClient ?? (isDriveConfigured(env) ? createDriveClient(env) : null);
  const directory = env.UPLOAD_DIR || !driveClient ? materialDirectory(env) : null;

  const PUBLIC_CATALOGUE_CACHE_CONTROL = 'public, max-age=60, stale-while-revalidate=120';

  const sendList = (fetchList) => async (req, res) => {
    const body = await fetchList(req.query);
    res.setHeader('Cache-Control', PUBLIC_CATALOGUE_CACHE_CONTROL);
    res.json(body);
  };

  const sendItem = (fetchItem) => async (req, res) => {
    const item = await fetchItem(req.params.id);
    if (!item) return res.status(404).json({ error: 'Not found' });
    res.setHeader('Cache-Control', PUBLIC_CATALOGUE_CACHE_CONTROL);
    res.json(item);
  };

  const isDriveMaterial = (material) =>
    Boolean(material && (material.storageProvider === 'gdrive' || material.driveFileId));

  const streamDrivePdf = async (req, res, next, material, exportFile) => {
    if (!driveClient) throw new HttpError(503, 'Google Drive storage is not configured.');
    if (!material.driveFileId) throw new HttpError(404, 'PDF unavailable');
    const abortController = new AbortController();
    let nodeStream = null;
    const onClose = () => {
      if (!res.writableEnded) {
        abortController.abort();
        nodeStream?.destroy();
      }
    };
    res.on('close', onClose);
    try {
      const upstream = await driveClient.getFileStream(material.driveFileId, {
        rangeHeader: req.headers.range,
        signal: abortController.signal
      });
      if (abortController.signal.aborted || res.destroyed) {
        await upstream.body?.cancel?.().catch(() => {});
        res.off('close', onClose);
        return;
      }
      res.status(upstream.status);
      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': exportFile
          ? 'attachment; filename="aktu-question-paper.pdf"'
          : 'inline; filename="study-material.pdf"',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': 'sandbox',
        'Accept-Ranges': 'bytes'
      });
      if (upstream.contentLength) {
        res.set('Content-Length', upstream.contentLength);
      } else if (upstream.status === 200 && Number.isInteger(material.size) && material.size > 0) {
        res.set('Content-Length', String(material.size));
      }
      if (upstream.contentRange) res.set('Content-Range', upstream.contentRange);
      if (/^[a-f\d]{64}$/.test(material.contentHash || '')) res.set('ETag', `"${material.contentHash}"`);

      nodeStream = Readable.fromWeb(upstream.body);
      pipeline(nodeStream, res, (error) => {
        res.off('close', onClose);
        if (!error || abortController.signal.aborted) return;
        if (!res.headersSent) next(error);
      });
    } catch (error) {
      res.off('close', onClose);
      if (abortController.signal.aborted) return;
      throw error;
    }
  };

  const sendPdf = (exportFile) => async (req, res, next) => {
      res.set('Cache-Control', 'no-store');
      const material = await service.getMaterialFile(req.params.id, { includeGuestAccess: !req.user });
      if (!req.user && !isGuestFreeMaterial(material)) {
        return res.status(401).json({ error: 'Sign in required' });
      }
      if (!material) throw new HttpError(404, 'PDF unavailable');
      if (exportFile && material.type !== 'pyq') {
        return res.status(403).json({ error: 'Only previous-year papers can be exported.' });
      }
      if (isDriveMaterial(material)) {
        return await streamDrivePdf(req, res, next, material, exportFile);
      }
      if (!directory) throw new HttpError(404, 'PDF unavailable');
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
      const material = await service.getMaterialFile(req.params.id, { includeGuestAccess: !req.user });
      if (!/^[1-9]\d{0,3}$/.test(req.params.page) || material?.type !== 'pyq' || !Number.isInteger(material.pageCount) ||
          page > material.pageCount || !/^[a-f\d]{64}$/.test(material.contentHash || '') ||
          req.params.version !== material.contentHash) throw new HttpError(404, 'Preview unavailable');
      if (!req.user && !isGuestFreeMaterial(material)) return res.status(401).json({ error: 'Sign in required' });
      let path;
      if (isDriveMaterial(material)) {
        if (!driveClient || !material.driveFileId || (material.size && material.size > MAX_PDF_BYTES)) {
          throw new HttpError(404, 'Preview unavailable');
        }
        path = await driveClient.downloadToTempFile(material.driveFileId, material.contentHash);
      } else {
        if (!directory) throw new HttpError(404, 'Preview unavailable');
        const resolved = await resolveMaterialFile(directory, material.filePath);
        if (resolved.size > MAX_PDF_BYTES) throw new HttpError(404, 'Preview unavailable');
        path = resolved.path;
      }
      const image = await renderPyqPreview(path, material.contentHash, page);
      res.set('X-Content-Type-Options', 'nosniff');
      res.type('png').send(image);
    }
  };
}
