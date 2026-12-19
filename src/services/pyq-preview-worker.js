import { readFile } from 'node:fs/promises';
import { parentPort } from 'node:worker_threads';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const pdfJsRoot = dirname(fileURLToPath(import.meta.resolve('pdfjs-dist/package.json'))).replaceAll('\\', '/');
const MAX_EDGE = 1600;
const IDLE_DOC_TTL_MS = 15_000;

let activeDoc = null;

async function destroyEntry(entry) {
  if (!entry) return;
  if (entry.timer) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
  if (entry.document?.destroy) {
    try {
      await entry.document.destroy();
    } catch {
      // Ignore teardown errors on broken or already-destroyed handles.
    }
  }
  if (entry.loading?.destroy && entry.loading !== entry.document) {
    try {
      await entry.loading.destroy();
    } catch {
      // Ignore teardown errors on broken or already-destroyed handles.
    }
  }
}

export async function destroyActiveDoc() {
  const current = activeDoc;
  activeDoc = null;
  await destroyEntry(current);
}

function scheduleIdleDestroy(entry) {
  if (entry.timer) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
  entry.timer = setTimeout(() => {
    if (activeDoc === entry) {
      void destroyActiveDoc();
    }
  }, IDLE_DOC_TTL_MS);
  entry.timer.unref?.();
}

async function getActiveDocument(filePath) {
  if (activeDoc && activeDoc.path === filePath && activeDoc.document) {
    if (activeDoc.timer) {
      clearTimeout(activeDoc.timer);
      activeDoc.timer = null;
    }
    return activeDoc;
  }

  if (activeDoc) {
    await destroyActiveDoc();
  }

  const loading = getDocument({
    data: new Uint8Array(await readFile(filePath)),
    cMapUrl: `${pdfJsRoot}/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${pdfJsRoot}/standard_fonts/`,
    wasmUrl: `${pdfJsRoot}/wasm/`,
    isEvalSupported: false,
    maxImageSize: 16000000
  });
  const entry = { path: filePath, loading, document: null, timer: null };
  activeDoc = entry;
  try {
    entry.document = await loading.promise;
    return entry;
  } catch (error) {
    if (activeDoc === entry) {
      await destroyActiveDoc();
    } else {
      await destroyEntry(entry);
    }
    throw error;
  }
}

async function renderPage(filePath, pageNumber) {
  let entry;
  let page;
  let succeeded = false;
  try {
    entry = await getActiveDocument(filePath);
    page = await entry.document.getPage(pageNumber);
    const base = page.getViewport({ scale: 1 });
    if (!Number.isFinite(base.width) || !Number.isFinite(base.height) || base.width <= 0 || base.height <= 0) {
      throw new Error('Invalid page size');
    }
    const viewport = page.getViewport({ scale: Math.min(2.5, MAX_EDGE / Math.max(base.width, base.height)) });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
    const png = canvas.toBuffer('image/png');
    succeeded = true;
    return png;
  } finally {
    try {
      page?.cleanup?.();
    } catch {
      // Ignore page cleanup errors so handle lifecycle completes cleanly.
    }
    if (succeeded && entry && activeDoc === entry) {
      scheduleIdleDestroy(entry);
    } else if (entry) {
      if (activeDoc === entry) {
        await destroyActiveDoc();
      } else {
        await destroyEntry(entry);
      }
    }
  }
}

process.on('beforeExit', () => {
  void destroyActiveDoc();
});

if (parentPort) {
  parentPort.on('message', async ({ path, page }) => {
    try {
      parentPort.postMessage({ png: await renderPage(path, page) });
    } catch {
      parentPort.postMessage({ error: true });
    }
  });
}
