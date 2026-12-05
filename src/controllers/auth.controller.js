import { toNodeHandler } from 'better-auth/node';

/**
 * Creates Express handlers for auth configuration, Better Auth endpoints, and the current session user.
 */
export function createAuthController(auth, providers = {}) {
  return {
    getAuthConfig: (_req, res) => res.json(providers),
    handleAuth: toNodeHandler(auth),
    getCurrentUser: (req, res) => {
      res.set('Cache-Control', 'no-store');
      const { id, name, email, emailVerified } = req.user;
      res.json({ user: { id, name, email, emailVerified } });
    }
  };
}
