import { Router } from 'express';
import { createAuthController } from '../controllers/auth.controller.js';
import { requireAuth } from '../middlewares/auth.middleware.js';

/**
 * Builds the Express router for authentication providers, Better Auth callbacks, and /api/me.
 */
export function createAuthRouter(auth, providers = {}, env = process.env) {
  const router = Router();
  const controller = createAuthController(auth, providers, env);

  router.get('/auth-config', controller.getAuthConfig);
  router.all('/auth/*splat', controller.handleAuth);
  router.get('/me', requireAuth(auth), controller.getCurrentUser);

  return router;
}
