import { readFile } from 'node:fs/promises';
import { parentPort } from 'node:worker_threads';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const pdfJsRoot = dirname(fileURLToPath(import.meta.resolve('pdfjs-dist/package.json'))).replaceAll('\\', '/');
const MAX_EDGE = 1600;

async function renderPage(path, pageNumber) {
  const loading = getDocument({
    data: new Uint8Array(await readFile(path)),
    cMapUrl: `${pdfJsRoot}/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${pdfJsRoot}/standard_fonts/`,
    wasmUrl: `${pdfJsRoot}/wasm/`,
    isEvalSupported: false,
    maxImageSize: 16000000
  });
  try {
    const document = await loading.promise;
    const page = await document.getPage(pageNumber);
    const base = page.getViewport({ scale: 1 });
    if (!Number.isFinite(base.width) || !Number.isFinite(base.height) || base.width <= 0 || base.height <= 0) {
      throw new Error('Invalid page size');
    }
    const viewport = page.getViewport({ scale: Math.min(2.5, MAX_EDGE / Math.max(base.width, base.height)) });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
    return canvas.toBuffer('image/png');
  } finally {
    await loading.destroy();
  }
}

parentPort.on('message', async ({ path, page }) => {
  try {
    parentPort.postMessage({ png: await renderPage(path, page) });
  } catch {
    parentPort.postMessage({ error: true });
  }
});
