import { Router } from 'express';
import { createHealthController } from '../controllers/health.controller.js';

/**
 * Builds the Express router for root info and /health checks.
 */
export function createHealthRouter(connection) {
  const router = Router();
  const controller = createHealthController(connection);

  router.get('/', controller.getRoot);
  router.get('/health', controller.getHealth);

  return router;
}
