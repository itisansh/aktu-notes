import { createReadStream } from 'node:fs';
import { createAktuNoDobProvider, ResultProviderError } from '../services/aktu-nodob-provider.service.js';
import { parseRollNo } from '../services/result-calc.service.js';
import { writeResultPdfToTempFile } from '../services/result-pdf.service.js';
import { createResultGuard } from '../services/result-rate-limit.service.js';
import { resolveClientIp } from '../utils/clientIp.js';

function sendProviderError(res, error) {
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
      const clientIp = resolveClientIp(req, env);
      const limit = guard.checkLookupLimit(clientIp, rollNo, { isCached: Boolean(cached) });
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
        return sendProviderError(res, error);
      }
    },

    downloadNoDobPdf: async (req, res) => {
      res.set('Cache-Control', 'no-store');
      const rollNo = parseRollNo(req.query?.rollNo);
      if (!rollNo) {
        return res.status(400).json({
          error: 'INVALID_ROLL',
          message: 'Enter 13-digit university roll number'
        });
      }

      const clientIp = resolveClientIp(req, env);
      const limit = guard.checkPdfLimit(clientIp, rollNo);
      if (!limit.allowed) {
        res.set('Retry-After', String(limit.retryAfterSeconds));
        return res.status(429).json({
          error: 'RATE_LIMITED',
          message: limit.message,
          retryAfterSeconds: limit.retryAfterSeconds
        });
      }

      let resolved;
      try {
        resolved = await resolveResultForRoll(rollNo);
      } catch (error) {
        return sendProviderError(res, error);
      }

      if (resolved.directUrl) {
        return res.status(200).json({
          directUrl: resolved.directUrl,
          expiresIn: 'use now'
        });
      }

      let tempPdf;
      try {
        tempPdf = await writeResultPdfToTempFile(resolved.result, {
          dir: options.tempPdfDir,
          ttlMs: options.tempPdfTtlMs,
          now: options.now
        });
      } catch {
        return res.status(500).json({
          error: 'PDF_GENERATION_FAILED',
          message: 'Could not generate result PDF right now. Please try again.'
        });
      }

      res.status(200);
      res.set('Content-Type', 'application/pdf');
      res.set('Content-Disposition', `attachment; filename="${tempPdf.downloadFilename}"`);
      res.set('Content-Length', String(tempPdf.size));
      res.set('X-Temp-File-Expires-At', tempPdf.expiresAt);
      res.set('Cache-Control', 'no-store');

      const stream = createReadStream(tempPdf.filePath);
      stream.on('error', () => {
        if (!res.headersSent) {
          res.status(500).json({ error: 'PDF_READ_FAILED', message: 'Could not send result PDF.' });
        } else {
          res.destroy();
        }
      });
      res.on('close', () => {
        if (!res.writableEnded) stream.destroy();
      });
      return stream.pipe(res);
    }
  };
}
