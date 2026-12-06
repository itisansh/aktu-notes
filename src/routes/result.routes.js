import express, { Router } from 'express';
import { createResultController } from '../controllers/result.controller.js';

/**
 * Builds the Express router for /api/result endpoints.
 */
export function createResultRouter(options = {}) {
  const router = Router();
  const controller = createResultController(options);

  router.use(express.json({ limit: '4kb' }));
  router.use((error, _req, res, next) => {
    if (error && error.type === 'entity.parse.failed') {
      return res.status(400).json({
        error: 'INVALID_REQUEST',
        message: 'Invalid JSON request body'
      });
    }
    return next(error);
  });

  router.get('/health', controller.getHealth);
  router.post('/no-dob', controller.lookupNoDob);
  router.get('/no-dob/pdf', controller.downloadNoDobPdf);

  return router;
}
