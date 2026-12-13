import { Platform } from 'react-native';
import BlobUtil from 'react-native-blob-util';
import { pyqExportUrl } from './api';
import { downloadPdfToFile } from './downloads';
import { isGuestFreeMaterial, LibraryError, readableMaterial } from './types';
import type { Material } from './types';
import { sharePdfWithChatGpt } from './reader-native';

export type PyqAction = 'download' | 'share' | 'chatgpt';
const RETAIN_MS = 24 * 60 * 60 * 1000;
let exportSequence = 0;

export async function exportPyq(
  input: Material,
  action: PyqAction,
  signal: AbortSignal,
  progress: (fraction: number) => void = () => {}
) {
  if (input.type !== 'pyq') throw new LibraryError('Only previous-year papers can be exported.');
  const material = readableMaterial(input);
  const saveToDownloads = action === 'download' && Platform.OS === 'android' && Number(Platform.Version) >= 29;
  const sharing = saveToDownloads || action === 'chatgpt' ? null : await import('expo-sharing');
  if (sharing && !await sharing.isAvailableAsync()) {
    throw new LibraryError('PDF export is unavailable on this device.');
  }
  if (signal.aborted) throw new LibraryError('Download cancelled.');
  const fs = BlobUtil.fs;
  const root = `${fs.dirs.CacheDir}/aktu-pyq-exports`;
  if (!await fs.exists(root)) {
    await fs.mkdir(root).catch(async error => {
      if (!await fs.exists(root)) throw error;
    });
  }
  const now = Date.now();
  const existing = await fs.ls(root);
  await Promise.allSettled(existing.filter(name => /^\d{13}-\d+$/.test(name) && now - Number(name.split('-')[0]) > RETAIN_MS)
    .map(name => fs.unlink(`${root}/${name}`)));
  const directory = `${root}/${now}-${++exportSequence}`;
  const title = material.title.replace(/[^\p{L}\p{N} _-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 72);
  const name = `AKTU - ${title || 'Question paper'}.pdf`;
  const path = `${directory}/${name}`;
  await fs.mkdir(directory);
  let keepForSharing = false;

  try {
    await downloadPdfToFile(pyqExportUrl(material._id), path, !isGuestFreeMaterial(material), signal, progress);
    const stat = await fs.stat(path);
    if (Number(stat.size) !== material.size || await fs.hash(path, 'sha256') !== material.contentHash) {
      throw new LibraryError('This paper changed. Refresh Browse and try again.');
    }
    if (signal.aborted) throw new LibraryError('Download cancelled.');
    if (action === 'chatgpt') {
      await sharePdfWithChatGpt(path);
      keepForSharing = true;
      return 'chatgpt' as const;
    }
    if (sharing) {
      await sharing.shareAsync(encodeURI(`file://${path}`), {
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
        dialogTitle: action === 'download' ? 'Save PYQ PDF' : 'Share PYQ PDF'
      });
      // Recipients can open the URI after the share sheet closes.
      keepForSharing = true;
      return 'share-sheet' as const;
    }
    const uri = await BlobUtil.MediaCollection.copyToMediaStore({ name, parentFolder: 'AKTU Notes', mimeType: 'application/pdf' }, 'Download', path);
    if (!uri) throw new LibraryError('Could not save this paper to Downloads.');
    return 'downloads' as const;
  } finally {
    if (!keepForSharing) await fs.unlink(directory).catch(() => {});
  }
}
