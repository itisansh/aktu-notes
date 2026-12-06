import { pingDatabase } from '../database/db.js';
import { appUpdateInfo } from '../services/app-update.service.js';

/**
 * Creates Express handlers for the service root, database health, and app-version endpoints.
 */
export function createHealthController(connection, options = {}) {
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
    },
    getAppVersion: (_req, res) => {
      res.set('Cache-Control', 'no-store');
      res.json(appUpdateInfo(options.env));
    }
  };
}
