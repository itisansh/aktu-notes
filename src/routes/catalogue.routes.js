import express, { Router } from 'express';
import { createCatalogueController } from '../controllers/catalogue.controller.js';
import { optionalAuth } from '../middlewares/auth.middleware.js';
import { createCatalogueRateLimiter } from '../services/catalogue-rate-limit.service.js';
import { verifyBearerToken } from '../utils/bearerAuth.js';
import { resolveClientIp } from '../utils/clientIp.js';

/**
 * Builds the Express router for /api/subjects, /api/materials, and internal worker authorization routes.
 */
export function createCatalogueRouter(connection, auth, options = {}) {
  const router = Router();
  const env = options.env || process.env;
  const controller = createCatalogueController(connection, options);

  // Outer IP DoS guard (fast, runs before optionalAuth DB lookup)
  const fileIpDosGuard = createCatalogueRateLimiter({ windowMs: 60_000, max: 120, env });
  // Inner identity-aware guard (runs AFTER optionalAuth so college Wi-Fi users get independent buckets)
  const fileIdentityLimiter = createCatalogueRateLimiter({
    windowMs: 60_000,
    max: 25,
    env,
    keyGenerator: (req) => (req.user?.id ? `u:${req.user.id}` : `g:${resolveClientIp(req, env)}`)
  });
  const previewLimiter = createCatalogueRateLimiter({ windowMs: 60_000, max: 60, env });
  const searchLimiter = createCatalogueRateLimiter({ windowMs: 60_000, max: 90, env });
  const limitTextSearch = (req, res, next) => (
    req.query?.q !== undefined ? searchLimiter(req, res, next) : next()
  );

  const requireWorkerSecret = (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const configured = String(env.WORKER_SHARED_SECRET || '').trim();
    const presented = req.headers['x-worker-secret'];
    const authHeader = typeof presented === 'string' && presented.trim()
      ? `Bearer ${presented.trim()}`
      : req.headers.authorization;
    const check = verifyBearerToken(authHeader, configured, {
      unconfiguredError: 'Worker secret is not configured.',
      missingError: 'Missing worker authorization.',
      invalidError: 'Invalid worker authorization.'
    });
    if (!check.ok) return res.status(check.status).json({ error: check.error });
    return next();
  };

  router.get('/sources', controller.listSources);
  router.get('/labs', controller.listLabs);
  router.get('/subjects', limitTextSearch, controller.listSubjects);
  router.get('/subjects/:id', controller.getSubjectById);
  router.get('/materials', limitTextSearch, controller.listMaterials);
  router.get('/materials/:id', controller.getMaterialById);

  router.get('/materials/:id/file', fileIpDosGuard, optionalAuth(auth), fileIdentityLimiter, controller.getFile);
  router.get('/materials/:id/export', fileIpDosGuard, optionalAuth(auth), fileIdentityLimiter, controller.exportPyq);
  router.get('/materials/:id/preview/:version/:page', previewLimiter, optionalAuth(auth), controller.previewPyq);

  router.post(
    '/internal/materials/:id/authorize',
    requireWorkerSecret,
    express.json({ limit: '2kb' }),
    optionalAuth(auth),
    fileIdentityLimiter,
    controller.authorizeMaterial
  );

  return router;
}
