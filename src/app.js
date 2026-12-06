import express from 'express';
import { createAuthRouter } from './routes/auth.routes.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createCatalogueRouter } from './routes/catalogue.routes.js';
import { createAppMetaRouter } from './routes/app.routes.js';
import { notFoundHandler, errorHandler } from './middlewares/error.middleware.js';

/**
 * Creates and configures the Express application instance.
 */
export function createApp(connection, auth, providers = {}, options = {}) {
  const app = express();
  app.disable('x-powered-by');

  if (auth) {
    app.use('/api', createAuthRouter(auth, providers));
  }
  app.use('/', createHealthRouter(connection, options));
  app.use('/api', createAppMetaRouter(options));
  app.use('/api', createCatalogueRouter(connection, auth, options));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
