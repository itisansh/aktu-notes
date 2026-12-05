/**
 * Error class for client-facing input and query validation failures.
 */
export class InputError extends Error {}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
