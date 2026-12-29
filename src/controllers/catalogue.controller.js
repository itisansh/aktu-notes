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

  const PUBLIC_CATALOGUE_CACHE_CONTROL = 'public, max-age=60, s-maxage=300, stale-while-revalidate=300';
  const SEARCH_CATALOGUE_CACHE_CONTROL = 'public, max-age=60, stale-while-revalidate=120';

  const sendList = (fetchList) => async (req, res) => {
    const body = await fetchList(req.query);
    res.setHeader(
      'Cache-Control',
      req.query?.q !== undefined ? SEARCH_CATALOGUE_CACHE_CONTROL : PUBLIC_CATALOGUE_CACHE_CONTROL
    );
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

  const authorizeMaterial = async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const action = req.body?.action === 'export' ? 'export' : 'file';
    const exportFile = action === 'export';
    const forceRefreshToken = req.body?.forceRefreshToken === true;

    const material = await service.getMaterialFile(req.params.id, { includeGuestAccess: !req.user });
    if (!req.user && !isGuestFreeMaterial(material)) {
      return res.status(401).json({ error: 'Sign in required' });
    }
    if (!material) {
      return res.status(404).json({ error: 'PDF unavailable' });
    }
    if (exportFile && material.type !== 'pyq') {
      return res.status(403).json({ error: 'Only previous-year papers can be exported.' });
    }

    const contentDisposition = exportFile
      ? 'attachment; filename="aktu-question-paper.pdf"'
      : 'inline; filename="study-material.pdf"';

    if (!isDriveMaterial(material)) {
      return res.json({
        allowed: true,
        storageProvider: 'local',
        size: material.size || null,
        contentHash: material.contentHash || null,
        contentDisposition
      });
    }

    if (!driveClient) {
      return res.status(503).json({ error: 'Google Drive storage is not configured.' });
    }
    if (!material.driveFileId) {
      return res.status(404).json({ error: 'PDF unavailable' });
    }

    if (forceRefreshToken && typeof driveClient.invalidateToken === 'function') {
      driveClient.invalidateToken();
    }
    const driveAccessToken = await driveClient.getAccessToken();

    return res.json({
      allowed: true,
      storageProvider: 'gdrive',
      driveFileId: material.driveFileId,
      size: material.size || null,
      contentHash: material.contentHash || null,
      contentDisposition,
      driveAccessToken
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
    authorizeMaterial,
    previewPyq: async (req, res) => {
      const page = Number(req.params.page);
      const material = await service.getMaterialFile(req.params.id, { includeGuestAccess: true });
      if (!/^[1-9]\d{0,3}$/.test(req.params.page) || material?.type !== 'pyq' || !Number.isInteger(material.pageCount) ||
          page > material.pageCount || !/^[a-f\d]{64}$/.test(material.contentHash || '') ||
          req.params.version !== material.contentHash) {
        res.set('Cache-Control', 'no-store');
        throw new HttpError(404, 'Preview unavailable');
      }

      const guestFree = isGuestFreeMaterial(material);
      if (!req.user && !guestFree) {
        res.set('Cache-Control', 'no-store');
        return res.status(401).json({ error: 'Sign in required' });
      }

      const etag = `"${material.contentHash}-p${page}"`;
      res.set('ETag', etag);
      res.set('X-Content-Type-Options', 'nosniff');
      if (guestFree) {
        res.set('Cache-Control', 'public, max-age=86400, s-maxage=604800, immutable');
      } else {
        res.set('Cache-Control', 'private, max-age=3600');
        res.set('Vary', 'Cookie');
      }

      const ifNoneMatch = String(req.headers['if-none-match'] || '').trim();
      if (ifNoneMatch === etag || ifNoneMatch === `W/${etag}`) {
        return res.status(304).end();
      }

      try {
        let path;
        if (isDriveMaterial(material)) {
          if (!driveClient || !material.driveFileId || (material.size && material.size > MAX_PDF_BYTES)) {
            res.set('Cache-Control', 'no-store');
            throw new HttpError(404, 'Preview unavailable');
          }
          path = await driveClient.downloadToTempFile(material.driveFileId, material.contentHash);
        } else {
          if (!directory) {
            res.set('Cache-Control', 'no-store');
            throw new HttpError(404, 'Preview unavailable');
          }
          const resolved = await resolveMaterialFile(directory, material.filePath);
          if (resolved.size > MAX_PDF_BYTES) {
            res.set('Cache-Control', 'no-store');
            throw new HttpError(404, 'Preview unavailable');
          }
          path = resolved.path;
        }
        const image = await renderPyqPreview(path, material.contentHash, page);
        return res.type('png').send(image);
      } catch (error) {
        res.set('Cache-Control', 'no-store');
        throw error;
      }
    }
  };
}
