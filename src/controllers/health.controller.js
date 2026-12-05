import { pingDatabase } from '../database/db.js';

/**
 * Creates Express handlers for the service root and database health endpoints.
 */
export function createHealthController(connection) {
  return {
    getRoot: (_req, res) => res.json({ name: 'AKTU Notes', module: 'Catalogue', status: 'running' }),
    getHealth: async (_req, res) => {
      res.set('Cache-Control', 'no-store');
      try {
        await pingDatabase(connection);
        res.json({ status: 'ok', database: 'connected' });
      } catch {
        res.status(503).json({ status: 'unavailable', database: 'disconnected' });
      }
    }
  };
}
