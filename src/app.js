import compression from 'compression';
import { appConfigInfo, appUpdateInfo } from './services/app-update.service.js';
import express from 'express';
import { createAnnouncementService } from './services/announcements.service.js';
import {
  createDeveloperNoticeService,
  releaseFeed,
  verifyDeveloperNoticeToken
} from './services/developer-notices.service.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createCatalogueRouter } from './routes/catalogue.routes.js';
import { createResultRouter } from './routes/result.routes.js';
import { createAdminRouter } from './routes/admin.routes.js';
import { createDriveClient, isDriveConfigured } from './services/gdrive.service.js';
import { createCatalogueRateLimiter } from './services/catalogue-rate-limit.service.js';
import { notFoundHandler, errorHandler } from './middlewares/error.middleware.js';

function parseTrustProxy(value) {
  if (value === undefined || value === null || value === '') return 1;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  const hops = Number(normalized);
  if (Number.isInteger(hops) && hops >= 0) return hops;
  return String(value).trim();
}

/**
 * Creates and configures the Express application instance.
 */
export function createApp(connection, auth, providers = {}, options = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', parseTrustProxy(options.env?.TRUST_PROXY ?? process.env.TRUST_PROXY));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if ((options.env?.NODE_ENV ?? process.env.NODE_ENV) === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  app.use(compression({
    filter: (req, res) => {
      const type = String(res.getHeader('Content-Type') || '').toLowerCase();
      if (type.includes('application/pdf') || type.startsWith('image/')) return false;
      return compression.filter(req, res);
    }
  }));

  if (auth) {
    app.use('/api', createAuthRouter(auth, providers, options.env));
  }
  app.use('/', createHealthRouter(connection, options));
  app.get('/api/app-config', (_req, res) => {
    res.set('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=300');
    res.json(appConfigInfo(options.env));
  });
  const announcements = options.announcements || createAnnouncementService(connection, options.env ? { env: options.env } : undefined);
  app.locals.announcements = announcements;
  app.get('/api/announcements', async (_req, res, next) => {
    try {
      res.set('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
      res.json(await announcements.read());
    } catch (error) { next(error); }
  });

  const developerNotices = options.developerNotices || createDeveloperNoticeService(connection);
  app.locals.developerNotices = developerNotices;
  app.get('/api/download/latest', (_req, res) => {
    const fallbackApkUrl = 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.3/aktu-notes-v1.0.3.apk';
    const candidate = appUpdateInfo(options.env).apkUrl;
    const isOfficialReleaseApk = typeof candidate === 'string'
      && /^https:\/\/github\.com\/itisansh\/aktu-notes\/releases\/download\/[^?#]+\.apk(?:[?#].*)?$/i.test(candidate);
    res.set('Cache-Control', 'no-store');
    return res.redirect(302, isOfficialReleaseApk ? candidate : fallbackApkUrl);
  });
  app.get('/api/developer-notices', async (_req, res, next) => {
    try {
      res.set('Cache-Control', 'public, max-age=30, s-maxage=120, stale-while-revalidate=300');
      res.json(releaseFeed(await developerNotices.read(), appUpdateInfo(options.env).latestVersion));
    } catch (error) { next(error); }
  });
  const devNoticeWriteLimiter = createCatalogueRateLimiter({ windowMs: 60_000, max: 15 });
  app.post('/api/developer-notices', devNoticeWriteLimiter, express.json({ limit: '16kb' }), async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store');
      const authCheck = verifyDeveloperNoticeToken(req.headers.authorization, options.env);
      if (!authCheck.ok) return res.status(authCheck.status).json({ error: authCheck.error });
      const item = await developerNotices.publish(req.body);
      return res.status(201).json({ item });
    } catch (error) {
      if (error instanceof Error && /must be|Invalid/.test(error.message)) {
        return res.status(400).json({ error: error.message });
      }
      return next(error);
    }
  });
  app.delete('/api/developer-notices/:id', devNoticeWriteLimiter, async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store');
      const authCheck = verifyDeveloperNoticeToken(req.headers.authorization, options.env);
      if (!authCheck.ok) return res.status(authCheck.status).json({ error: authCheck.error });
      const removed = await developerNotices.remove(req.params.id);
      if (!removed) return res.status(404).json({ error: 'Notice not found.' });
      return res.json({ deleted: true });
    } catch (error) {
      return next(error);
    }
  });
  const env = options.env || process.env;
  const sharedDriveClient = options.driveClient ?? (isDriveConfigured(env) ? createDriveClient(env) : null);
  app.use('/api/result', createResultRouter(options));
  app.use('/api/admin', createAdminRouter(connection, { ...options, driveClient: sharedDriveClient, announcements }));
  app.use('/api', createCatalogueRouter(connection, auth, { ...options, driveClient: sharedDriveClient }));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
