import { toNodeHandler } from 'better-auth/node';

/**
 * Creates Express handlers for auth configuration, Better Auth endpoints, and the current session user.
 */
export function createAuthController(auth, providers = {}) {
  const authHandler = toNodeHandler(auth);
  return {
    getAuthConfig: (_req, res) => res.json(providers),
    handleAuth: (req, res) => {
      // Overwrite any client-supplied internal IP header using Express's trust-proxy req.ip
      // so multi-hop X-Forwarded-For headers resolve per-client instead of sharing one bucket.
      delete req.headers['x-resolved-client-ip'];
      if (req.ip) {
        req.headers['x-resolved-client-ip'] = req.ip;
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
