import { Router } from 'express';
import { createCatalogueController } from '../controllers/catalogue.controller.js';
import { optionalAuth } from '../middlewares/auth.middleware.js';
import { createCatalogueRateLimiter } from '../services/catalogue-rate-limit.service.js';

/**
 * Builds the Express router for /api/subjects and /api/materials routes.
 */
export function createCatalogueRouter(connection, auth, options = {}) {
  const router = Router();
  const controller = createCatalogueController(connection, options);
  const previewLimiter = createCatalogueRateLimiter({ windowMs: 60_000, max: 180 });
  const fileLimiter = createCatalogueRateLimiter({ windowMs: 60_000, max: 120 });
  const searchLimiter = createCatalogueRateLimiter({ windowMs: 60_000, max: 120 });
  const limitTextSearch = (req, res, next) => (
    req.query?.q !== undefined ? searchLimiter(req, res, next) : next()
  );

  router.get('/sources', controller.listSources);
  router.get('/labs', controller.listLabs);
  router.get('/subjects', limitTextSearch, controller.listSubjects);
  router.get('/subjects/:id', controller.getSubjectById);
  router.get('/materials', limitTextSearch, controller.listMaterials);
  router.get('/materials/:id', controller.getMaterialById);
  router.get('/materials/:id/file', fileLimiter, optionalAuth(auth), controller.getFile);
  router.get('/materials/:id/export', fileLimiter, optionalAuth(auth), controller.exportPyq);
  router.get('/materials/:id/preview/:version/:page', previewLimiter, optionalAuth(auth), controller.previewPyq);

  return router;
}
