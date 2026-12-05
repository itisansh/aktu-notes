/**
 * Creates Express handlers for the service root and database health endpoints.
 */
export function createHealthController(db) {
  return {
    getRoot: (_req, res) => res.json({ name: 'AKTU Notes', module: 'Catalogue', status: 'running' }),
    getHealth: async (_req, res) => {
      res.set('Cache-Control', 'no-store');
      try {
        await db.command({ ping: 1 }, { timeoutMS: 3000 });
        res.json({ status: 'ok', database: 'connected' });
      } catch {
        res.status(503).json({ status: 'unavailable', database: 'disconnected' });
      }
    }
  };
}
