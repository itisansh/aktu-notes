import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdtemp, readFile, rename, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { MAX_PDF_BYTES, readJson, resolveNotesDir, walkPdfs } from './sync.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = join(ROOT, 'config.json');

export const DEFAULT_MAX_BYTES = MAX_PDF_BYTES;
export const QUALITY_PRESETS = [
  { name: 'printer-300', pdfSettings: '/printer', dpi: 300 },
  { name: 'ebook-200', pdfSettings: '/ebook', dpi: 200 },
  { name: 'ebook-150', pdfSettings: '/ebook', dpi: 150 },
  { name: 'ebook-120', pdfSettings: '/ebook', dpi: 120 },
  { name: 'screen-96', pdfSettings: '/screen', dpi: 96 },
  { name: 'screen-72', pdfSettings: '/screen', dpi: 72 }
];

/**
 * Formats a byte count in MiB for human-readable CLI output.
 */
export function formatMiB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

/**
 * Builds Ghostscript arguments for a single PDF compression pass.
 */
export function buildGhostscriptArgs(inputPath, outputPath, preset = QUALITY_PRESETS[0]) {
  return [
    '-sDEVICE=pdfwrite',
    '-dCompatibilityLevel=1.5',
    `-dPDFSETTINGS=${preset.pdfSettings}`,
    '-dColorConversionStrategy=/LeaveColorUnchanged',
    '-dNOPAUSE',
    '-dQUIET',
    '-dBATCH',
    '-dDetectDuplicateImages=true',
    '-dCompressFonts=true',
    '-dSubsetFonts=true',
    '-dDownsampleColorImages=true',
    '-dDownsampleGrayImages=true',
    '-dDownsampleMonoImages=true',
    '-dColorImageDownsampleType=/Bicubic',
    '-dGrayImageDownsampleType=/Bicubic',
    '-dMonoImageDownsampleType=/Subsample',
    `-dColorImageResolution=${preset.dpi}`,
    `-dGrayImageResolution=${preset.dpi}`,
    `-dMonoImageResolution=${preset.dpi}`,
    `-sOutputFile=${outputPath}`,
    inputPath
  ];
}

/**
 * Verifies Ghostscript is installed and executable.
 */
export function ensureGhostscript(gsBin = 'gs', runProcess = spawnSync) {
  const res = runProcess(gsBin, ['--version'], { encoding: 'utf8' });
  if (res.error || res.status !== 0) {
    throw new Error(
      'Ghostscript (gs) is not installed or not on PATH. Install it with: sudo apt-get update && sudo apt-get install -y ghostscript'
    );
  }
  return String(res.stdout || '').trim();
}

/**
 * Validates that a PDF is readable, unencrypted, and within 1–2000 pages.
 */
export async function validatePdfIntegrity(filePath) {
  const info = await stat(filePath);
  if (info.size < 1) {
    throw new Error(`Empty PDF file: ${filePath}`);
  }
  const bytes = await readFile(filePath);
  if (bytes.subarray(0, 5).toString() !== '%PDF-') {
    throw new Error(`Missing %PDF- header: ${filePath}`);
  }
  const pdf = await PDFDocument.load(bytes, { throwOnInvalidObject: true, updateMetadata: false });
  const pageCount = pdf.getPageCount();
  if (pdf.isEncrypted || pageCount < 1 || pageCount > 2000) {
    throw new Error(`PDF must be unencrypted and 1–2000 pages: ${filePath}`);
  }
  return { size: info.size, pageCount };
}

/**
 * Replaces targetPath safely using a sibling temporary file before atomic rename.
 */
async function replaceFileSafely(sourcePath, targetPath) {
  const siblingTmp = join(dirname(targetPath), `.compress-tmp-${process.pid}-${Date.now()}.pdf`);
  try {
    await copyFile(sourcePath, siblingTmp);
    await rename(siblingTmp, targetPath);
  } catch (error) {
    await rm(siblingTmp, { force: true }).catch(() => {});
    throw error;
  }
}

/**
 * Scans target paths (files or directories) and returns PDFs matching the size filter.
 */
export async function findTargetPdfs(targets, { maxBytes = DEFAULT_MAX_BYTES, includeAll = true } = {}) {
  const candidates = [];
  for (const target of targets) {
    const absTarget = resolve(target);
    const info = await stat(absTarget);
    if (info.isDirectory()) {
      const walked = await walkPdfs(absTarget);
      for (const item of walked) {
        const fileStat = await stat(item.fullPath);
        candidates.push({ fullPath: item.fullPath, size: fileStat.size });
      }
    } else if (info.isFile() && /\.pdf$/i.test(absTarget)) {
      candidates.push({ fullPath: absTarget, size: info.size });
    }
  }

  const seen = new Set();
  const unique = [];
  for (const item of candidates) {
    if (seen.has(item.fullPath)) continue;
    seen.add(item.fullPath);
    if (includeAll || item.size > maxBytes) {
      unique.push(item);
    }
  }
  return unique.sort((a, b) => b.size - a.size || a.fullPath.localeCompare(b.fullPath));
}

/**
 * Compresses one PDF in-place.
 * Files already <= maxBytes only run the high-quality 300 DPI pass so visual quality is preserved;
 * oversized files step down the preset ladder only as far as needed to fit <= maxBytes.
 */
export async function compressPdfFile(
  fullPath,
  {
    maxBytes = DEFAULT_MAX_BYTES,
    presets = QUALITY_PRESETS,
    gsBin = 'gs',
    runProcess = spawnSync,
    dryRun = false
  } = {}
) {
  const original = await validatePdfIntegrity(fullPath);
  if (dryRun) {
    return {
      file: fullPath,
      status: 'dry-run',
      originalSize: original.size,
      compressedSize: original.size,
      pageCount: original.pageCount
    };
  }

  const effectivePresets = original.size <= maxBytes ? presets.slice(0, 1) : presets;
  const workDir = await mkdtemp(join(tmpdir(), 'aktu-gs-'));
  let best = null;
  let lastError = null;

  try {
    for (let i = 0; i < effectivePresets.length; i += 1) {
      const preset = effectivePresets[i];
      const outPath = join(workDir, `out-${i}-${preset.name}.pdf`);
      const args = buildGhostscriptArgs(fullPath, outPath, preset);
      const res = runProcess(gsBin, args, { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });

      if (res.error) {
        lastError = res.error;
        continue;
      }
      if (res.status !== 0 || !existsSync(outPath)) {
        const details = [res.stderr, res.stdout].filter(Boolean).join(' ').trim();
        lastError = new Error(`gs exited with ${res.status}${details ? `: ${details}` : ''}`);
        continue;
      }

      let candidate;
      try {
        candidate = await validatePdfIntegrity(outPath);
      } catch (err) {
        lastError = err;
        continue;
      }

      if (candidate.pageCount !== original.pageCount) {
        lastError = new Error(
          `Page count changed (${original.pageCount} -> ${candidate.pageCount}) under preset ${preset.name}`
        );
        continue;
      }

      if (!best || candidate.size < best.size) {
        best = { ...candidate, preset: preset.name, outPath };
      }

      if (candidate.size < original.size && candidate.size <= maxBytes) {
        await replaceFileSafely(outPath, fullPath);
        return {
          file: fullPath,
          status: 'compressed',
          preset: preset.name,
          originalSize: original.size,
          compressedSize: candidate.size,
          pageCount: candidate.pageCount
        };
      }
    }

    if (best && best.size > maxBytes) {
      throw new Error(
        `Could not compress below ${formatMiB(maxBytes)} (smallest candidate was ${formatMiB(best.size)} via ${best.preset}); original preserved.`
      );
    }
    if (best && best.size >= original.size) {
      return {
        file: fullPath,
        status: 'skipped-not-smaller',
        preset: best.preset,
        originalSize: original.size,
        compressedSize: original.size,
        pageCount: original.pageCount
      };
    }
    throw lastError || new Error(`Compression failed for ${fullPath}`);
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

export function parseCompressArgs(argv = process.argv.slice(2)) {
  const dryRun = argv.includes('--dry-run');
  const oversizedOnly = argv.includes('--oversized-only');
  const includeAll = !oversizedOnly;
  const help = argv.includes('--help') || argv.includes('-h');
  const dirArg = argv.find((arg) => arg.startsWith('--dir='));
  const maxMbArg = argv.find((arg) => arg.startsWith('--max-mb='));
  const positional = argv.filter((arg) => !arg.startsWith('-'));

  let maxBytes = DEFAULT_MAX_BYTES;
  if (maxMbArg) {
    const mb = Number(maxMbArg.slice(9));
    if (!Number.isFinite(mb) || mb <= 0) {
      throw new Error(`Invalid --max-mb value: "${maxMbArg.slice(9)}"`);
    }
    maxBytes = Math.floor(mb * 1024 * 1024);
  }

  return {
    dryRun,
    oversizedOnly,
    includeAll,
    help,
    dirOverride: dirArg ? resolve(dirArg.slice(6)) : null,
    maxBytes,
    positional
  };
}

function printHelp() {
  console.log(
    [
      'AKTU Notes — Local PDF Compressor (Ghostscript)',
      '',
      'Usage:',
      '  node notes-sync/commands.mjs compress [options] [files-or-dirs...]',
      '',
      'Options:',
      '  --dry-run         List PDFs that would be checked/compressed without modifying files.',
      '  --oversized-only  Only process PDFs exceeding the max-mb limit (default processes all PDFs).',
      '  --dir=<path>      Override localNotesDir from notes-sync/config.json.',
      '  --max-mb=<num>    Maximum target size in MiB (default: 25).',
      '  --help, -h        Show this help message.'
    ].join('\n')
  );
}

async function main() {
  const opts = parseCompressArgs();
  if (opts.help) {
    printHelp();
    return;
  }

  let baseDir = opts.dirOverride;
  if (!baseDir && opts.positional.length === 0) {
    const config = await readJson(CONFIG_PATH, null);
    if (!config) {
      throw new Error('Missing notes-sync/config.json.');
    }
    baseDir = resolveNotesDir(config);
  }

  const scanTargets = opts.positional.length > 0 ? opts.positional.map((p) => resolve(p)) : [baseDir];
  for (const target of scanTargets) {
    if (!existsSync(target)) {
      throw new Error(`Target path not found: ${target}`);
    }
  }

  const matches = await findTargetPdfs(scanTargets, {
    maxBytes: opts.maxBytes,
    includeAll: opts.includeAll
  });

  if (matches.length === 0) {
    console.log(`No matching PDFs found (limit: ${formatMiB(opts.maxBytes)}).`);
    return;
  }

  if (!opts.dryRun) {
    const gsVersion = ensureGhostscript();
    console.log(`Using Ghostscript ${gsVersion}`);
  }

  console.log(
    `Found ${matches.length} PDF(s) ${opts.includeAll ? 'to optimize' : `exceeding ${formatMiB(opts.maxBytes)}`}:`
  );

  let compressedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  let totalSavedBytes = 0;

  for (const item of matches) {
    const label = baseDir ? relative(baseDir, item.fullPath) || item.fullPath : item.fullPath;
    try {
      const result = await compressPdfFile(item.fullPath, {
        maxBytes: opts.maxBytes,
        dryRun: opts.dryRun
      });
      if (result.status === 'dry-run') {
        const tag = result.originalSize > opts.maxBytes ? 'OVERSIZED' : 'OPTIMIZE-300DPI';
        console.log(`  [${tag}] ${label} (${formatMiB(result.originalSize)}, ${result.pageCount} pages)`);
      } else if (result.status === 'compressed') {
        compressedCount += 1;
        totalSavedBytes += result.originalSize - result.compressedSize;
        const pct = (((result.originalSize - result.compressedSize) / result.originalSize) * 100).toFixed(1);
        console.log(
          `  [COMPRESSED:${result.preset}] ${label}: ${formatMiB(result.originalSize)} -> ${formatMiB(result.compressedSize)} (-${pct}%, ${result.pageCount} pages)`
        );
      } else {
        skippedCount += 1;
        console.log(`  [SKIPPED] ${label}: already optimal (${formatMiB(result.originalSize)})`);
      }
    } catch (error) {
      failedCount += 1;
      console.error(`  [ERROR] ${label}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (!opts.dryRun) {
    console.log(
      `\nCompression finished: ${compressedCount} compressed (saved ${formatMiB(totalSavedBytes)}), ${skippedCount} already optimal, ${failedCount} failed.`
    );
  }
  if (failedCount > 0) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\nCompress failed: ${err.message}`);
    process.exitCode = 1;
  });
}
