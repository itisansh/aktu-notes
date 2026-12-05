import { Router } from 'express';
import { createHealthController } from '../controllers/health.controller.js';

/**
 * Builds the Express router for root info and /health checks.
 */
export function createHealthRouter(db) {
  const router = Router();
  const controller = createHealthController(db);

  router.get('/', controller.getRoot);
  router.get('/health', controller.getHealth);

  return router;
}
