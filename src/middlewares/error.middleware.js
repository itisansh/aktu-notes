import { HttpError, InputError } from '../utils/errors.js';
import mongoose from 'mongoose';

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
  if (error instanceof mongoose.Error.ValidationError || error instanceof mongoose.Error.CastError || error instanceof mongoose.Error.StrictModeError) {
    return res.status(400).json({ error: 'Invalid subject or study material data' });
  }
  const status = error instanceof HttpError ? error.status : isInputError || error.type === 'entity.parse.failed' ? 400 : error.status === 413 ? 413 : 500;
  res.status(status).json({
    error: error instanceof HttpError || isInputError ? error.message : status === 400 ? 'Invalid JSON body' : status === 413 ? 'Request is too large' : 'Unable to complete request'
  });
}
