import { Router } from 'express';
import { createCatalogueController } from '../controllers/catalogue.controller.js';

/**
 * Builds the Express router for /api/subjects and /api/materials routes.
 */
export function createCatalogueRouter(db) {
  const router = Router();
  const controller = createCatalogueController(db);

  router.get('/subjects', controller.listSubjects);
  router.get('/subjects/:id', controller.getSubjectById);
  router.get('/materials', controller.listMaterials);
  router.get('/materials/:id', controller.getMaterialById);

  return router;
}
