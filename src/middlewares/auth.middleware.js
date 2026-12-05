import { fromNodeHeaders } from 'better-auth/node';

/**
 * Middleware that enforces an active Better Auth session and attaches req.user and req.session.
 */
export function requireAuth(auth) {
  return async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!auth) {
      return res.status(401).json({ error: 'Sign in required' });
    }
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) {
      return res.status(401).json({ error: 'Sign in required' });
    }
    req.user = session.user;
    req.session = session.session;
    next();
  };
}
