import { Router } from 'express';
import { createCatalogueController } from '../controllers/catalogue.controller.js';
import { optionalAuth } from '../middlewares/auth.middleware.js';

/**
 * Builds the Express router for /api/subjects and /api/materials routes.
 */
export function createCatalogueRouter(connection, auth, options = {}) {
  const router = Router();
  const controller = createCatalogueController(connection, options);

  router.get('/sources', controller.listSources);
  router.get('/labs', controller.listLabs);
  router.get('/subjects', controller.listSubjects);
  router.get('/subjects/:id', controller.getSubjectById);
  router.get('/materials', controller.listMaterials);
  router.get('/materials/:id', controller.getMaterialById);
  router.get('/materials/:id/file', optionalAuth(auth), controller.getFile);
  router.get('/materials/:id/export', optionalAuth(auth), controller.exportPyq);
  router.get('/materials/:id/preview/:version/:page', optionalAuth(auth), controller.previewPyq);

  return router;
}
