import { Router } from 'express';
import { createHealthController } from '../controllers/health.controller.js';

/**
 * Builds the Express router for root info and /health checks.
 */
export function createHealthRouter(connection, options = {}) {
  const router = Router();
  const controller = createHealthController(connection, options);

  router.get('/', controller.getRoot);
  router.get('/health', controller.getHealth);
  router.get('/api/app-version', controller.getAppVersion);

  return router;
}
