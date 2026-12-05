import express from 'express';
import { addCatalogueRoutes, InputError } from './catalogue.js';
import { toNodeHandler, fromNodeHeaders } from 'better-auth/node';

export function createApp(db, auth, providers = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (auth) {
    app.get('/api/auth-config', (_req, res) => res.json(providers));
    app.all('/api/auth/*splat', toNodeHandler(auth));
    app.get('/api/me', async (req, res) => {
      res.set('Cache-Control', 'no-store');
      const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
      if (!session) return res.status(401).json({ error: 'Sign in required' });
      res.json({ user: { id: session.user.id, name: session.user.name, email: session.user.email, emailVerified: session.user.emailVerified } });
    });
  }
  app.get('/', (_req, res) => res.json({ name: 'AKTU Notes', module: 'Catalogue', status: 'running' }));
  app.get('/health', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      await db.command({ ping: 1 }, { timeoutMS: 3000 });
      res.json({ status: 'ok', database: 'connected' });
    } catch {
      res.status(503).json({ status: 'unavailable', database: 'disconnected' });
    }
  });
  addCatalogueRoutes(app, db);
  app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use((error, _req, res, _next) => {
    res.status(error instanceof InputError ? 400 : 500).json({ error: error instanceof InputError ? error.message : 'Unable to load catalogue' });
  });
  return app;
}
