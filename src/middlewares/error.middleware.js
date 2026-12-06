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
export function errorHandler(error, _req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof mongoose.Error.ValidationError || error instanceof mongoose.Error.CastError || error instanceof mongoose.Error.StrictModeError) {
    return res.status(400).json({ error: 'Invalid subject or study material data' });
  }
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: error.message });
  }
  if (error instanceof InputError) {
    return res.status(400).json({ error: error.message });
  }
  res.status(500).json({ error: 'Unable to complete request' });
}
