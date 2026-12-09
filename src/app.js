import express from 'express';
import { createAnnouncementService } from './services/announcements.service.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createCatalogueRouter } from './routes/catalogue.routes.js';
import { createResultRouter } from './routes/result.routes.js';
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

  if (auth) {
    app.use('/api', createAuthRouter(auth, providers));
  }
  app.use('/', createHealthRouter(connection, options));
  const announcements = options.announcements || createAnnouncementService(connection);
  app.locals.announcements = announcements;
  app.get('/api/announcements', async (_req, res, next) => {
    try {
      res.set('Cache-Control', 'public, max-age=60');
      res.json(await announcements.read());
    } catch (error) { next(error); }
  });
  app.use('/api/result', createResultRouter(options));
  app.use('/api', createCatalogueRouter(connection, auth, options));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
