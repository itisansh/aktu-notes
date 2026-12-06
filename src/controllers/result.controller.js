import { createAktuNoDobProvider, ResultProviderError } from '../services/aktu-nodob-provider.service.js';
import { parseRollNo } from '../services/result-calc.service.js';
import { createResultGuard } from '../services/result-rate-limit.service.js';

/**
 * Creates Express handlers for /api/result/* endpoints.
 */
export function createResultController(options = {}) {
  const env = options.env || process.env;
  const provider = options.resultProvider || createAktuNoDobProvider({
    env,
    fetchImpl: options.fetchImpl,
    logger: options.logger
  });
  const guard = options.resultGuard || createResultGuard({
    limits: options.resultLimits,
    now: options.now
  });

  async function resolveResultForRoll(rollNo) {
    const cached = guard.getCachedResult(rollNo);
    if (cached) {
      return { result: cached.result, directUrl: cached.directUrl || null, cached: true };
    }
    const fetched = await provider.fetchResultDetailsByRollNo(rollNo);
    guard.setCachedResult(rollNo, {
      result: fetched.result,
      directUrl: fetched.directUrl || null
    });
    return { result: fetched.result, directUrl: fetched.directUrl || null, cached: false };
  }

  return {
    getHealth: (_req, res) => {
      res.set('Cache-Control', 'no-store');
      res.json(provider.getHealth());
    },

    lookupNoDob: async (req, res) => {
      res.set('Cache-Control', 'no-store');
      const rollNo = parseRollNo(req.body?.rollNo);
      if (!rollNo) {
        return res.status(400).json({
          error: 'INVALID_ROLL',
          message: 'Enter 13-digit university roll number'
        });
      }

      const cached = guard.getCachedResult(rollNo);
      const limit = guard.checkLookupLimit(req.ip, rollNo, { isCached: Boolean(cached) });
      if (!limit.allowed) {
        res.set('Retry-After', String(limit.retryAfterSeconds));
        return res.status(429).json({
          error: 'RATE_LIMITED',
          message: limit.message,
          retryAfterSeconds: limit.retryAfterSeconds
        });
      }

      if (cached) {
        return res.json(cached.result);
      }

      try {
        const { result } = await resolveResultForRoll(rollNo);
        return res.json(result);
      } catch (error) {
        if (error instanceof ResultProviderError) {
          return res.status(error.status).json({
            error: error.code === 'PROVIDER_NOT_CONFIGURED' ? 'PROVIDER_DOWN' : error.code,
            message: error.message
          });
        }
        return res.status(502).json({
          error: 'PROVIDER_DOWN',
          message: 'No-DOB provider is down. Try official View Result above.'
        });
      }
    }
  };
}
