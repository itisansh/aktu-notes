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

export async function downloadPdfToFile(
  url: string, destination: string, signInRequired: boolean, signal: AbortSignal,
  progress: (fraction: number) => void = () => {}
) {
  const headers = await sessionHeaders();
  if (signal.aborted) throw new LibraryError('Download cancelled.');
  if (!headers.Cookie && signInRequired) throw new ApiError(401, 'Please sign in again.');
  const task = BlobUtil.config({ path: destination, overwrite: true, trusty: false, followRedirect: false, timeout: 120000 })
    .fetch('GET', url, headers);
  const cancel = () => { task.cancel(() => {}); };
  signal.addEventListener('abort', cancel);
  task.progress({ interval: 100 }, (received, total) => progress(total > 0 ? Math.max(0, Math.min(received / total, 1)) : 0));
  try {
    const response = await task;
    if (signal.aborted) throw new LibraryError('Download cancelled.');
    const info = response.info();
    if (info.status === 401) throw new ApiError(401, 'Please sign in again.');
    const mime = Object.entries(info.headers).find(([key]) => key.toLowerCase() === 'content-type')?.[1];
    if (info.status !== 200 || typeof mime !== 'string' || !mime.toLowerCase().startsWith('application/pdf')) throw new LibraryError('Could not download this PDF. Please try again.');
  } catch (error) {
    if (signal.aborted) throw new LibraryError('Download cancelled.');
    if (error instanceof ApiError || error instanceof LibraryError) throw error;
    throw new LibraryError('Download failed. Check your connection and try again.');
  } finally { signal.removeEventListener('abort', cancel); }
}
