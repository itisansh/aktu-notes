import { Platform, Share } from 'react-native';
import BlobUtil from 'react-native-blob-util';
import { resultPdfEndpoint, ResultApiError } from './result-api';
import { validateRollNumber } from './result-calc';
import {
  buildResultPdfFilename,
  classifyResultPdfResponse,
  readHeaderCaseInsensitive
} from './result-pdf-helpers';

export type DownloadedResultPdf =
  | {
      kind: 'direct';
      directUrl: string;
      expiresIn: string;
    }
  | {
      kind: 'temp-pdf';
      filePath: string;
      expiresAt: string | null;
    };

export type ShareResultPdfOutcome = {
  ok: boolean;
  savedToDownloads: boolean;
  message: string;
};

/**
 * Returns true when a cached result PDF still exists on device storage.
 */
export async function resultPdfExists(filePath: string): Promise<boolean> {
  if (!filePath) return false;
  try {
    return await BlobUtil.fs.exists(filePath);
  } catch {
    return false;
  }
}

/**
 * Fetches /api/result/no-dob/pdf once: returns direct AKTU link if present, or downloads temp PDF to app cache.
 */
export async function downloadResultPdf(rollNo: string, signal?: AbortSignal): Promise<DownloadedResultPdf> {
  const check = validateRollNumber(rollNo);
  if (!check.valid) {
    throw new ResultApiError(400, 'INVALID_ROLL', check.error || 'Enter 13-digit university roll number.');
  }
  if (signal?.aborted) {
    throw new ResultApiError(499, 'ABORTED', 'Download cancelled.');
  }

  const filename = buildResultPdfFilename(check.rollNo);
  const cacheDir = BlobUtil.fs.dirs.CacheDir;
  const finalPath = `${cacheDir}/${filename}`;
  const partPath = `${finalPath}.${Date.now()}.part`;

  const task = BlobUtil.config({
    path: partPath,
    overwrite: true,
    trusty: false,
    followRedirect: false,
    timeout: 30000
  }).fetch('GET', resultPdfEndpoint(check.rollNo));

  const cancel = () => {
    task.cancel(() => {});
  };
  signal?.addEventListener('abort', cancel);

  try {
    const response = await task;
    if (signal?.aborted) {
      throw new ResultApiError(499, 'ABORTED', 'Download cancelled.');
    }

    const info = response.info();
    const status = Number(info.status) || 0;
    const headers = (info.headers || {}) as Record<string, unknown>;
    const contentType = (readHeaderCaseInsensitive(headers, 'content-type') || '').toLowerCase();

    if (status !== 200 || contentType.includes('application/json') || !contentType.includes('application/pdf')) {
      const bodyText = await BlobUtil.fs.readFile(partPath, 'utf8').catch(() => '');
      const classified = classifyResultPdfResponse({ status, headers, bodyText });
      if (classified.kind === 'direct') {
        return classified;
      }
      throw new ResultApiError(502, 'INVALID_PDF_RESPONSE', 'Could not open result PDF.');
    }

    const stat = await BlobUtil.fs.stat(partPath);
    if (!stat || Number(stat.size) <= 0) {
      throw new ResultApiError(502, 'EMPTY_PDF', 'Downloaded result PDF was empty. Please try again.');
    }

    if (await BlobUtil.fs.exists(finalPath)) {
      await BlobUtil.fs.unlink(finalPath);
    }
    await BlobUtil.fs.mv(partPath, finalPath);

    const classified = classifyResultPdfResponse({ status, headers });
    return {
      kind: 'temp-pdf',
      filePath: finalPath,
      expiresAt: classified.kind === 'temp-pdf' ? classified.expiresAt : null
    };
  } catch (error) {
    if (error instanceof ResultApiError) throw error;
    throw new ResultApiError(502, 'PDF_DOWNLOAD_FAILED', 'Could not download result PDF right now. Try official View Result.');
  } finally {
    signal?.removeEventListener('abort', cancel);
    await BlobUtil.fs.unlink(partPath).catch(() => {});
  }
}

/**
 * Saves or shares a downloaded temporary result PDF safely across restricted Android/iOS devices.
 */
export async function shareResultPdf(filePath: string, rollNo: string): Promise<ShareResultPdfOutcome> {
  try {
    const exists = await BlobUtil.fs.exists(filePath);
    if (!exists) {
      return {
        ok: false,
        savedToDownloads: false,
        message: 'Local PDF file is no longer in cache. Tap Download PDF again.'
      };
    }

    const filename = buildResultPdfFilename(rollNo);

    if (Platform.OS === 'android') {
      let mediaUri: string | null = null;
      try {
        mediaUri = await BlobUtil.MediaCollection.copyToMediaStore(
          { name: filename, parentFolder: '', mimeType: 'application/pdf' } as never,
          'Download',
          filePath
        );
      } catch {
        mediaUri = null;
      }

      try {
        await BlobUtil.android.actionViewIntent(
          mediaUri || filePath,
          'application/pdf',
          'Open or Share AKTU Result PDF'
        );
        return {
          ok: true,
          savedToDownloads: Boolean(mediaUri),
          message: mediaUri
            ? `Saved to Downloads as ${filename}.`
            : 'Opened PDF chooser.'
        };
      } catch {
        if (mediaUri) {
          return {
            ok: true,
            savedToDownloads: true,
            message: `Saved to Downloads as ${filename}.`
          };
        }
      }
      return {
        ok: false,
        savedToDownloads: false,
        message: 'Could not open a PDF viewer or save to Downloads on this device.'
      };
    }

    if (Platform.OS === 'ios') {
      const fileUri = filePath.startsWith('file://') ? filePath : `file://${filePath}`;
      try {
        await Share.share({
          title: filename,
          url: fileUri
        });
        return {
          ok: true,
          savedToDownloads: false,
          message: 'Share sheet opened.'
        };
      } catch {
        try {
          await BlobUtil.ios.openDocument(filePath);
          return {
            ok: true,
            savedToDownloads: false,
            message: 'Opened document options.'
          };
        } catch {
          // Fall through to safe failure message below
        }
      }
    }

    return {
      ok: false,
      savedToDownloads: false,
      message: 'Could not open system share/save sheet on this device.'
    };
  } catch {
    return {
      ok: false,
      savedToDownloads: false,
      message: 'Could not share or save the PDF on this device.'
    };
  }
}
