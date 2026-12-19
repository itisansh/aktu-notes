import BlobUtil from 'react-native-blob-util';
import { ApiError, fetchMaterialById, materialFileUrl, sessionHeaders } from './api';
import { libraryStore } from './library-store';
import { PrivateDownloads } from './private-downloads.ts';
import { isGuestFreeMaterial, LibraryError, readableMaterial } from './types.ts';

let pending: Promise<PrivateDownloads> | undefined;
export function downloads(): Promise<PrivateDownloads> {
  if (!pending) pending = libraryStore().then(repository => new PrivateDownloads({
    // The library and reader use app-private storage. PYQ export uses a separate authenticated path.
    documents: BlobUtil.fs.dirs.DocumentDir,
    cache: BlobUtil.fs.dirs.CacheDir,
    exists: path => BlobUtil.fs.exists(path),
    mkdir: async path => { if (!await BlobUtil.fs.exists(path)) await BlobUtil.fs.mkdir(path); },
    list: path => BlobUtil.fs.ls(path),
    remove: async path => { if (await BlobUtil.fs.exists(path)) await BlobUtil.fs.unlink(path); },
    copy: async (from, to) => { await BlobUtil.fs.cp(from, to); },
    move: async (from, to) => { await BlobUtil.fs.mv(from, to); },
    size: async path => Number((await BlobUtil.fs.stat(path)).size),
    hash: path => BlobUtil.fs.hash(path, 'sha256'),
    freeSpace: async () => {
      const info = await BlobUtil.fs.df();
      const free = Number(info.internal_free ?? info.free);
      if (!Number.isFinite(free)) throw new LibraryError('Phone storage is unavailable. Please try again.');
      return free;
    },
    download: (material, destination, signal, progress) =>
      downloadPdfToFile(materialFileUrl(material._id), destination, material.type === 'pyq' || !isGuestFreeMaterial(material), signal, progress)
  }, repository, async (id, signal) => readableMaterial(await fetchMaterialById(id, signal))))
    .catch(error => { pending = undefined; throw error; });
  return pending;
}

export const MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024;
const SIZE_LIMIT_ERROR = 'This PDF exceeds the 25 MB limit.';

async function removePartialFile(path: string) {
  try {
    if (await BlobUtil.fs.exists(path)) await BlobUtil.fs.unlink(path);
  } catch {
    // Best-effort cleanup of partial temp files.
  }
}

export async function downloadPdfToFile(
  url: string, destination: string, signInRequired: boolean, signal: AbortSignal,
  progress: (fraction: number) => void = () => {}
) {
  const headers = await sessionHeaders();
  if (signal.aborted) throw new LibraryError('Download cancelled.');
  if (!headers.Cookie && signInRequired) throw new ApiError(401, 'Please sign in again.');
  const task = BlobUtil.config({ path: destination, overwrite: true, trusty: false, followRedirect: false, timeout: 120000 })
    .fetch('GET', url, headers);
  let sizeExceeded = false;
  const cancel = () => { task.cancel(() => {}); };
  signal.addEventListener('abort', cancel);
  task.progress({ interval: 100 }, (received, total) => {
    const receivedBytes = Number(received);
    const totalBytes = Number(total);
    if (
      (Number.isFinite(receivedBytes) && receivedBytes > MAX_DOWNLOAD_BYTES) ||
      (Number.isFinite(totalBytes) && totalBytes > MAX_DOWNLOAD_BYTES)
    ) {
      if (!sizeExceeded) {
        sizeExceeded = true;
        task.cancel(() => {});
      }
      return;
    }
    progress(
      Number.isFinite(totalBytes) && totalBytes > 0 && Number.isFinite(receivedBytes)
        ? Math.max(0, Math.min(receivedBytes / totalBytes, 1))
        : 0
    );
  });
  try {
    const response = await task;
    if (sizeExceeded) throw new LibraryError(SIZE_LIMIT_ERROR);
    if (signal.aborted) throw new LibraryError('Download cancelled.');
    const info = response.info();
    if (info.status === 401) throw new ApiError(401, 'Please sign in again.');
    const mime = Object.entries(info.headers).find(([key]) => key.toLowerCase() === 'content-type')?.[1];
    if (info.status !== 200 || typeof mime !== 'string' || !mime.toLowerCase().startsWith('application/pdf')) throw new LibraryError('Could not download this PDF. Please try again.');
    const contentLengthRaw = Object.entries(info.headers).find(([key]) => key.toLowerCase() === 'content-length')?.[1];
    const contentLength = typeof contentLengthRaw === 'string' || typeof contentLengthRaw === 'number' ? Number(contentLengthRaw) : NaN;
    if (Number.isFinite(contentLength) && contentLength > MAX_DOWNLOAD_BYTES) {
      throw new LibraryError(SIZE_LIMIT_ERROR);
    }
  } catch (error) {
    await removePartialFile(destination);
    if (sizeExceeded) throw new LibraryError(SIZE_LIMIT_ERROR);
    if (signal.aborted) throw new LibraryError('Download cancelled.');
    if (error instanceof ApiError || error instanceof LibraryError) throw error;
    throw new LibraryError('Download failed. Check your connection and try again.');
  } finally { signal.removeEventListener('abort', cancel); }
}
