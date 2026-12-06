import { Router } from 'express';
import { createAppMetaController } from '../controllers/app.controller.js';

/**
 * Builds the Express router for /api/results endpoints.
 */
export function createAppMetaRouter(options = {}) {
  const router = Router();
  const controller = createAppMetaController(options);

  router.get('/results/status', controller.getResultsStatus);
  router.get('/results', controller.getAktuResult);

  return router;
}
