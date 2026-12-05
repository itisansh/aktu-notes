import { InputError } from '../utils/errors.js';

/**
 * Fallback middleware for unmatched routes.
 */
export function notFoundHandler(_req, res) {
  res.status(404).json({ error: 'Not found' });
}

/**
 * Central Express error handler mapping validation errors to 400 and unexpected errors to 500.
 */
export function errorHandler(error, _req, res, _next) {
  const isInputError = error instanceof InputError;
  res.status(isInputError ? 400 : 500).json({
    error: isInputError ? error.message : 'Unable to load catalogue'
  });
}
