import { toNodeHandler } from 'better-auth/node';
import { resolveClientIp } from '../utils/clientIp.js';

/**
 * Creates Express handlers for auth configuration, Better Auth endpoints, and the current session user.
 */
export function createAuthController(auth, providers = {}, env = process.env) {
  const authHandler = toNodeHandler(auth);
  return {
    getAuthConfig: (_req, res) => res.json(providers),
    handleAuth: (req, res) => {
      delete req.headers['x-resolved-client-ip'];
      const clientIp = resolveClientIp(req, env);
      if (clientIp && clientIp !== 'unknown') {
        req.headers['x-resolved-client-ip'] = clientIp;
      }
      return authHandler(req, res);
    },
    getCurrentUser: (req, res) => {
      res.set('Cache-Control', 'no-store');
      if (!req.user) return res.status(401).json({ error: 'Sign in required' });
      const { id, name, email, emailVerified } = req.user;
      res.json({ user: { id, name, email, emailVerified } });
    }
  };
}
