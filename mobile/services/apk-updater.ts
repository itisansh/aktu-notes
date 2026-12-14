import BlobUtil from 'react-native-blob-util';
import { isDirectApkUrl, validApkDownloadUrl } from './app-update';
import { LibraryError } from './types';

export type ApkDownloadProgress = {
  fraction: number;
  receivedBytes: number;
  totalBytes: number;
};

const UPDATES_DIR_NAME = 'aktu-updates';
const MIN_APK_BYTES = 100_000;

function sanitizeVersionTag(version: string): string {
  const cleaned = String(version || '').trim().replace(/[^0-9A-Za-z.-]/g, '');
  return cleaned || 'latest';
}

async function cleanupOldUpdateFiles(dir: string, keepFileName: string): Promise<void> {
  try {
    const exists = await BlobUtil.fs.exists(dir);
    if (!exists) return;
    const entries = await BlobUtil.fs.ls(dir);
    await Promise.all(
      entries
        .filter((name) => name !== keepFileName)
        .map((name) => BlobUtil.fs.unlink(`${dir}/${name}`).catch(() => {}))
    );
  } catch {
    // Non-fatal cache cleanup
  }
}

/**
 * Downloads the latest APK into cache/aktu-updates/ with live progress and verifies file integrity.
 */
export async function downloadUpdateApk(
  rawUrl: string,
  version: string,
  signal: AbortSignal,
  onProgress: (progress: ApkDownloadProgress) => void = () => {}
): Promise<string> {
  const safeUrl = validApkDownloadUrl(rawUrl);
  if (!safeUrl || !isDirectApkUrl(safeUrl)) {
    throw new LibraryError('Update link is not a direct APK file.');
  }
  if (signal.aborted) {
    throw new LibraryError('Update download cancelled.');
  }

  const updateDir = `${BlobUtil.fs.dirs.CacheDir}/${UPDATES_DIR_NAME}`;
  if (!(await BlobUtil.fs.exists(updateDir))) {
    await BlobUtil.fs.mkdir(updateDir);
  }

  const versionTag = sanitizeVersionTag(version);
  const finalName = `aktu-notes-v${versionTag}.apk`;
  const finalPath = `${updateDir}/${finalName}`;
  const tempPath = `${updateDir}/${finalName}.tmp`;

  if (await BlobUtil.fs.exists(finalPath)) {
    try {
      const existingStat = await BlobUtil.fs.stat(finalPath);
      if (Number(existingStat.size) > MIN_APK_BYTES) {
        onProgress({ fraction: 1, receivedBytes: Number(existingStat.size), totalBytes: Number(existingStat.size) });
        return finalPath;
      }
      await BlobUtil.fs.unlink(finalPath).catch(() => {});
    } catch {
      await BlobUtil.fs.unlink(finalPath).catch(() => {});
    }
  }

  await cleanupOldUpdateFiles(updateDir, finalName);
  if (await BlobUtil.fs.exists(tempPath)) {
    await BlobUtil.fs.unlink(tempPath).catch(() => {});
  }

  const task = BlobUtil.config({
    path: tempPath,
    overwrite: true,
    trusty: false,
    followRedirect: true,
    timeout: 180000
  }).fetch('GET', safeUrl);

  const onAbort = () => {
    task.cancel(() => {});
  };
  signal.addEventListener('abort', onAbort);

  task.progress({ interval: 150 }, (received, total) => {
    const recNum = Number(received) || 0;
    const totNum = Number(total) || 0;
    const fraction = totNum > 0 ? Math.max(0, Math.min(recNum / totNum, 1)) : 0;
    onProgress({ fraction, receivedBytes: recNum, totalBytes: totNum });
  });

  try {
    const response = await task;
    if (signal.aborted) {
      throw new LibraryError('Update download cancelled.');
    }
    const info = response.info();
    if (info.status < 200 || info.status >= 300) {
      throw new LibraryError(`Update server returned HTTP ${info.status}.`);
    }
    const contentType = Object.entries(info.headers).find(([key]) => key.toLowerCase() === 'content-type')?.[1];
    if (typeof contentType === 'string' && contentType.toLowerCase().includes('text/html')) {
      throw new LibraryError('Update URL returned a webpage instead of an APK.');
    }
    const stat = await BlobUtil.fs.stat(tempPath);
    const totalBytes = Number(stat.size) || 0;
    if (totalBytes <= MIN_APK_BYTES) {
      throw new LibraryError('Downloaded update package is incomplete.');
    }
    if (await BlobUtil.fs.exists(finalPath)) {
      await BlobUtil.fs.unlink(finalPath).catch(() => {});
    }
    await BlobUtil.fs.mv(tempPath, finalPath);
    onProgress({ fraction: 1, receivedBytes: totalBytes, totalBytes });
    return finalPath;
  } catch (error) {
    await BlobUtil.fs.unlink(tempPath).catch(() => {});
    if (signal.aborted) {
      throw new LibraryError('Update download cancelled.');
    }
    if (error instanceof LibraryError) throw error;
    throw new LibraryError('Could not download the update. You can open the download link in your browser.');
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}
