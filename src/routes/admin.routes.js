import express, { Router } from 'express';
import { createDriveClient, isDriveConfigured } from '../services/gdrive.service.js';
import { getDriveSyncStatus, syncDriveLibrary } from '../services/drive-sync.service.js';
import { createCatalogueRateLimiter } from '../services/catalogue-rate-limit.service.js';
import { verifyBearerToken } from '../utils/bearerAuth.js';

const DRIVE_FOLDER_ID_RE = /^[A-Za-z0-9_-]{10,128}$/;

/**
 * Timing-safe Bearer token verification for admin Google Drive sync routes.
 */
export function verifyDriveSyncToken(authHeader, env = process.env) {
  const configured = String(env.DRIVE_SYNC_SECRET || env.ADMIN_SYNC_TOKEN || env.ADMIN_SECRET || '').trim();
  return verifyBearerToken(authHeader, configured, {
    unconfiguredError: 'Drive sync secret is not configured.',
    missingError: 'Missing Drive sync authorization token.',
    invalidError: 'Invalid Drive sync authorization token.'
  });
}

function parseBool(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.trim().toLowerCase() === 'true' || value.trim() === '1';
  return false;
}

/**
 * Builds the Express router for /api/admin Google Drive sync endpoints.
 */
export function createAdminRouter(connection, options = {}) {
  const router = Router();
  const env = options.env || process.env;
  const adminLimiter = createCatalogueRateLimiter({ windowMs: 60_000, max: 20 });
  let activeSync = null;

  const requireSyncAuth = (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const authCheck = verifyDriveSyncToken(req.headers.authorization, env);
    if (!authCheck.ok) return res.status(authCheck.status).json({ error: authCheck.error });
    return next();
  };

  router.use(express.json({ limit: '16kb' }));

  router.get('/drive-sync/status', adminLimiter, requireSyncAuth, async (_req, res, next) => {
    try {
      const status = await getDriveSyncStatus(connection);
      res.json({
        ...status,
        driveConfigured: Boolean(options.driveClient || isDriveConfigured(env)),
        syncRunning: Boolean(activeSync)
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/drive-sync', adminLimiter, requireSyncAuth, async (req, res, next) => {
    if (activeSync) {
      return res.status(409).json({ error: 'A Google Drive sync is already in progress.' });
    }
    const driveClient = options.driveClient ?? (isDriveConfigured(env) ? createDriveClient(env) : null);
    if (!driveClient) {
      return res.status(503).json({ error: 'Google Drive credentials or GDRIVE_ROOT_FOLDER_ID are not configured.' });
    }

    const dryRun = parseBool(req.query.dryRun ?? req.body?.dryRun);
    const prune = parseBool(req.query.prune ?? req.body?.prune);
    const folderIdRaw = req.query.folderId ?? req.body?.folderId;
    let folderId;
    if (folderIdRaw !== undefined && folderIdRaw !== null && folderIdRaw !== '') {
      if (typeof folderIdRaw !== 'string') {
        return res.status(400).json({ error: 'Invalid folderId format.' });
      }
      const trimmedFolderId = folderIdRaw.trim();
      if (trimmedFolderId) {
        if (!DRIVE_FOLDER_ID_RE.test(trimmedFolderId)) {
          return res.status(400).json({ error: 'Invalid folderId format.' });
        }
        folderId = trimmedFolderId;
      }
    }
    const rawLimit = req.query.limit ?? req.body?.limit;
    const limit = rawLimit !== undefined && rawLimit !== '' ? Number(rawLimit) : 50;

    if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
      return res.status(400).json({ error: 'limit must be an integer between 1 and 500.' });
    }

    activeSync = syncDriveLibrary(connection, {
      driveClient,
      rootFolderId: env.GDRIVE_ROOT_FOLDER_ID,
      folderId,
      dryRun,
      prune,
      limit,
      catalog: options.catalog
    }).finally(() => {
      activeSync = null;
    });

    try {
      const result = await activeSync;
      return res.json(result);
    } catch (error) {
      return next(error);
    }
  });

  router.post('/announcements/refresh', adminLimiter, requireSyncAuth, async (_req, res, next) => {
    if (!options.announcements) {
      return res.status(503).json({ error: 'Announcement service is not configured.' });
    }
    try {
      const ok = await options.announcements.refresh();
      const feed = await options.announcements.read();
      return res.json({ ok, ...feed });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
