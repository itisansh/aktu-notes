import { Worker } from 'node:worker_threads';
import { HttpError } from '../utils/errors.js';

const MAX_PENDING = 24;
const MAX_CACHE_BYTES = 24 * 1024 * 1024;
const TIMEOUT_MS = 15000;
const pending = new Map();
const pageCache = new Map();
let cachedBytes = 0;
let queue = Promise.resolve();
let previewWorker;

function render(path, page) {
  return new Promise((resolve, reject) => {
    if (!previewWorker) {
      const created = new Worker(new URL('./pyq-preview-worker.js', import.meta.url));
      const discard = () => { if (previewWorker === created) previewWorker = undefined; };
      created.on('error', discard);
      created.on('exit', discard);
      previewWorker = created;
    }
    const worker = previewWorker;
    const timer = setTimeout(() => {
      previewWorker = undefined;
      void worker.terminate();
      finish(new HttpError(503, 'Preview timed out. Try again.'));
    }, TIMEOUT_MS);
    function finish(error, png) {
      clearTimeout(timer);
      worker.off('message', onMessage);
      worker.off('error', onFailure);
      worker.off('exit', onFailure);
      worker.unref();
      if (error) reject(error);
      else resolve(Buffer.from(png));
    }
    const onMessage = ({ png, error }) => finish(error ? new HttpError(422, 'This page could not be previewed.') : null, png);
    const onFailure = () => {
      previewWorker = undefined;
      finish(new HttpError(503, 'Preview unavailable. Try again.'));
    };
    worker.ref();
    worker.once('message', onMessage);
    worker.once('error', onFailure);
    worker.once('exit', onFailure);
    worker.postMessage({ path, page });
  });
}

export function renderPyqPreview(path, contentHash, page) {
  const key = `${contentHash}:${page}`;
  const cached = pageCache.get(key);
  if (cached) {
    pageCache.delete(key);
    pageCache.set(key, cached);
    return Promise.resolve(cached);
  }
  if (pending.has(key)) return pending.get(key);
  if (pending.size >= MAX_PENDING) throw new HttpError(503, 'Preview is busy. Try again.');
  const task = queue.then(() => render(path, page)).then(png => {
    if (png.length <= MAX_CACHE_BYTES) {
      while (cachedBytes + png.length > MAX_CACHE_BYTES) {
        const oldest = pageCache.keys().next().value;
        cachedBytes -= pageCache.get(oldest).length;
        pageCache.delete(oldest);
      }
      pageCache.set(key, png);
      cachedBytes += png.length;
    }
    return png;
  }).finally(() => pending.delete(key));
  pending.set(key, task);
  queue = task.catch(() => {});
  return task;
}
