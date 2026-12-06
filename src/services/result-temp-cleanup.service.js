import { mkdir, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const RESULT_PDF_TTL_HOURS = 6;
export const RESULT_PDF_TTL_MS = RESULT_PDF_TTL_HOURS * 60 * 60 * 1000;
export const RESULT_PDF_SWEEP_INTERVAL_MS = 30 * 60 * 1000;
export const RESULT_PDF_TMP_DIR = join(tmpdir(), 'aktu-result-pdfs');
export const MAX_TMP_PDF_FILES = 100;
export const MAX_TMP_PDF_BYTES = 25 * 1024 * 1024;

const PART_ORPHAN_TTL_MS = 5 * 60 * 1000;

/**
 * Resolves the ephemeral temp directory for generated result PDFs.
 * Never uses Render persistent disk (/var/data or UPLOAD_DIR).
 */
export function resolveTempPdfDir(customDir) {
  return resolve(customDir || RESULT_PDF_TMP_DIR);
}

/**
 * Deletes expired temp PDFs (older than TTL) and stale .part files from dir.
 * Logs only the count deleted, never file contents or student info.
 */
export async function sweepExpiredTempPdfs(options = {}) {
  const dir = resolveTempPdfDir(options.dir);
  const ttlMs = options.ttlMs ?? RESULT_PDF_TTL_MS;
  const now = typeof options.now === 'function' ? options.now() : (options.now ?? Date.now());
  const logger = options.logger || console;

  let entries;
  try {
    entries = await readdir(dir);
  } catch (error) {
    if (error && error.code === 'ENOENT') return { deleted: 0 };
    throw error;
  }

  let deleted = 0;
  for (const name of entries) {
    const isPart = name.endsWith('.pdf.part');
    const isPdf = name.endsWith('.pdf');
    if (!isPdf && !isPart) continue;

    const fullPath = join(dir, name);
    try {
      const info = await stat(fullPath);
      if (!info.isFile()) continue;
      const limit = isPart ? PART_ORPHAN_TTL_MS : ttlMs;
      if (now - info.mtimeMs >= limit) {
        await rm(fullPath, { force: true });
        deleted += 1;
      }
    } catch {
      // Ignore concurrent deletion during sweep.
    }
  }

  if (deleted > 0) {
    logger.info(`[result-temp-cleanup] deleted=${deleted}`);
  }
  return { deleted };
}

/**
 * Enforces hard count and byte caps on the temp PDF directory by evicting oldest files first.
 */
export async function enforceTempPdfCapacity(options = {}) {
  const dir = resolveTempPdfDir(options.dir);
  const maxFiles = options.maxFiles ?? MAX_TMP_PDF_FILES;
  const maxBytes = options.maxBytes ?? MAX_TMP_PDF_BYTES;
  const incomingBytes = Math.max(0, options.incomingBytes ?? 0);

  await mkdir(dir, { recursive: true });
  const entries = await readdir(dir);
  const files = [];
  let totalBytes = 0;

  for (const name of entries) {
    if (!name.endsWith('.pdf')) continue;
    const fullPath = join(dir, name);
    try {
      const info = await stat(fullPath);
      if (!info.isFile()) continue;
      files.push({ fullPath, mtimeMs: info.mtimeMs, size: info.size });
      totalBytes += info.size;
    } catch {
      // Ignore vanished entries.
    }
  }

  files.sort((a, b) => a.mtimeMs - b.mtimeMs);
  let evicted = 0;
  while (files.length > 0 && (files.length >= maxFiles || totalBytes + incomingBytes > maxBytes)) {
    const oldest = files.shift();
    if (!oldest) break;
    await rm(oldest.fullPath, { force: true }).catch(() => {});
    totalBytes = Math.max(0, totalBytes - oldest.size);
    evicted += 1;
  }

  return { evicted, remainingFiles: files.length, remainingBytes: totalBytes };
}

/**
 * Starts the 30-minute background sweeper for temporary result PDFs.
 */
export function startResultTempPdfSweeper(options = {}) {
  const intervalMs = options.intervalMs ?? RESULT_PDF_SWEEP_INTERVAL_MS;
  const runSweep = () => sweepExpiredTempPdfs(options).catch(() => ({ deleted: 0 }));

  void runSweep();
  const timer = setInterval(runSweep, intervalMs);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return {
    stop: () => clearInterval(timer),
    sweepNow: runSweep
  };
}
