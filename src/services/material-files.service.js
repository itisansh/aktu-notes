import { lstat, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { HttpError, InputError } from '../utils/errors.js';

export const MAX_PDF_BYTES = 25 * 1024 * 1024;

export function materialDirectory(env = process.env) {
  if (env.NODE_ENV === 'production' && (!env.UPLOAD_DIR || !isAbsolute(env.UPLOAD_DIR))) {
    throw new Error('Set UPLOAD_DIR to an absolute persistent disk directory.');
  }
  return resolve(env.UPLOAD_DIR || 'uploads');
}

export function isPathInside(root, target, { allowEqual = false } = {}) {
  const part = relative(root, target);
  if (!allowEqual && part === '') return false;
  return part !== '..' && !part.startsWith(`..${sep}`) && !isAbsolute(part);
}

export async function resolveMaterialFile(directory, filename) {
  if (typeof filename !== 'string' || filename.length > 200 || filename.includes('\\') || /^[A-Z]:/i.test(filename) || isAbsolute(filename) || !/\.pdf$/i.test(filename)) {
    throw new HttpError(404, 'PDF unavailable');
  }
  const path = resolve(directory, filename);
  if (!isPathInside(directory, path)) throw new HttpError(404, 'PDF unavailable');
  try {
    const [stat, root, canonical] = await Promise.all([lstat(path), realpath(directory), realpath(path)]);
    if (!stat.isFile() || stat.isSymbolicLink() || !isPathInside(root, canonical)) throw new HttpError(404, 'PDF unavailable');
    return { path: canonical, size: stat.size };
  } catch (error) {
    if (error instanceof HttpError || ['ENOENT', 'ENOTDIR'].includes(error.code)) throw new HttpError(404, 'PDF unavailable');
    throw error;
  }
}

export async function inspectMaterialFile(directory, filename) {
  const { path, size } = await resolveMaterialFile(directory, filename);
  if (size < 1 || size > MAX_PDF_BYTES) throw new InputError('PDF must be between 1 byte and 25 MB');
  return inspectPdfBytes(await readFile(path));
}

export async function inspectPdfBytes(bytes, { drive = false } = {}) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > MAX_PDF_BYTES) {
    throw new InputError(drive ? 'PDF must be between 1 byte and 25 MiB' : 'PDF must be between 1 byte and 25 MB');
  }
  if (bytes.subarray(0, 5).toString() !== '%PDF-') throw new InputError(drive ? 'File is not a valid PDF' : 'File is not a PDF');
  let pageCount;
  try {
    const pdf = await PDFDocument.load(bytes, { throwOnInvalidObject: true, updateMetadata: false });
    pageCount = pdf.getPageCount();
    if (pdf.isEncrypted || pageCount < 1 || pageCount > 2000) throw Error();
  } catch { throw new InputError(drive ? 'Use an unencrypted PDF with 1–2000 pages' : 'Use a valid, unencrypted PDF with 1–2000 pages'); }
  return { size: bytes.length, pageCount, contentHash: createHash('sha256').update(bytes).digest('hex') };
}
