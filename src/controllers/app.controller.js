import { HttpError } from '../utils/errors.js';

/**
 * Creates Express handlers for AKTU result status and roll-number lookup.
 */
export function createAppMetaController(options = {}) {
  const env = options.env || process.env;

  return {
    getResultsStatus: (_req, res) => {
      res.set('Cache-Control', 'no-store');
      const enabled = env.AKTU_RESULTS_ENABLED === 'true';
      res.json({ enabled, underConstruction: !enabled });
    },

    getAktuResult: (req, res) => {
      res.set('Cache-Control', 'no-store');
      const raw = req.query.rollNumber;
      const rollNumber = typeof raw === 'string' ? raw.trim() : '';
      if (!/^\d{8,15}$/.test(rollNumber)) {
        throw new HttpError(400, 'Enter a valid 8–15 digit AKTU roll number');
      }
      return res.status(503).json({
        error: 'AKTU Results without DOB is under construction and adding soon.',
        underConstruction: true
      });
    }
  };
}
