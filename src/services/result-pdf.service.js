import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { collectCarryOvers, ygpaForYear } from './result-calc.service.js';
import {
  enforceTempPdfCapacity,
  RESULT_PDF_TTL_MS,
  resolveTempPdfDir
} from './result-temp-cleanup.service.js';

const PAGE_W = 595.28; // A4 portrait
const PAGE_H = 841.89;
const MARGIN = 40;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FOOTER_RESERVE = 54;

const COLORS = {
  ink: rgb(0.06, 0.07, 0.09),
  muted: rgb(0.36, 0.4, 0.46),
  line: rgb(0.84, 0.86, 0.9),
  headerBg: rgb(0.95, 0.96, 0.98),
  accent: rgb(0.71, 0.33, 0.04),
  backBg: rgb(0.99, 0.92, 0.92),
  backInk: rgb(0.72, 0.11, 0.11),
  passInk: rgb(0.08, 0.5, 0.24),
  white: rgb(1, 1, 1)
};

/**
 * Strips characters unsupported by pdf-lib WinAnsi standard fonts so PDF generation never throws.
 */
function safePdfText(value, maxLen = 120) {
  if (value === null || value === undefined) return 'N/A';
  const str = String(value)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!str) return 'N/A';
  return str.length > maxLen ? `${str.slice(0, maxLen - 1)}...` : str;
}

function truncateToWidth(text, font, size, maxWidth) {
  let out = safePdfText(text, 200);
  if (font.widthOfTextAtSize(out, size) <= maxWidth) return out;
  while (out.length > 3 && font.widthOfTextAtSize(`${out}...`, size) > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}...`;
}

function formatNum(value) {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '-';
}

/**
 * Generates a clean marksheet-style provisional PDF buffer using pdf-lib.
 * Never includes percentage anywhere in the document.
 */
export async function buildResultPdfBytes(result) {
  const doc = await PDFDocument.create();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const pages = [];
  let page = doc.addPage([PAGE_W, PAGE_H]);
  pages.push(page);
  let y = PAGE_H - MARGIN;

  const newPage = () => {
    page = doc.addPage([PAGE_W, PAGE_H]);
    pages.push(page);
    y = PAGE_H - MARGIN;
  };

  const ensureSpace = (needed) => {
    if (y - needed < MARGIN + FOOTER_RESERVE) {
      newPage();
    }
  };

  // Top university & app header
  page.drawRectangle({
    x: MARGIN,
    y: y - 54,
    width: CONTENT_W,
    height: 54,
    color: COLORS.headerBg,
    borderColor: COLORS.line,
    borderWidth: 1
  });
  page.drawText('DR. A.P.J. ABDUL KALAM TECHNICAL UNIVERSITY, LUCKNOW', {
    x: MARGIN + 12,
    y: y - 20,
    size: 11,
    font: fontBold,
    color: COLORS.ink
  });
  page.drawText('Provisional OneView Result Summary  |  AKTU Notes', {
    x: MARGIN + 12,
    y: y - 38,
    size: 9.5,
    font: fontRegular,
    color: COLORS.accent
  });
  page.drawText(`Roll: ${safePdfText(result.rollNo, 20)}`, {
    x: PAGE_W - MARGIN - 130,
    y: y - 38,
    size: 9.5,
    font: fontBold,
    color: COLORS.ink
  });
  y -= 68;

  // Student header card
  const instituteText = [result.institute?.code, result.institute?.name].filter(Boolean).join(' - ');
  const courseText = [result.course?.name, result.course?.branchName].filter(Boolean).join(' / ');
  const infoLines = [
    ['Student Name', result.name || 'N/A', 'Roll Number', result.rollNo],
    ['Enrollment No', result.enrollmentNo || 'N/A', 'Father Name', result.fatherName || 'N/A'],
    ['Course / Branch', courseText || 'N/A', 'Gender', result.gender || 'N/A'],
    ['Institute', instituteText || 'N/A', result.dob ? 'DOB (AKTU Record)' : 'Fetched', result.dob || safePdfText(result.fetchedAt, 24)]
  ];

  const boxHeight = infoLines.length * 18 + 14;
  page.drawRectangle({
    x: MARGIN,
    y: y - boxHeight,
    width: CONTENT_W,
    height: boxHeight,
    borderColor: COLORS.line,
    borderWidth: 0.8
  });

  let rowY = y - 18;
  for (const [l1, v1, l2, v2] of infoLines) {
    page.drawText(`${l1}:`, { x: MARGIN + 10, y: rowY, size: 8.5, font: fontBold, color: COLORS.muted });
    page.drawText(truncateToWidth(v1, fontRegular, 8.5, 178), { x: MARGIN + 88, y: rowY, size: 8.5, font: fontRegular, color: COLORS.ink });
    page.drawText(`${l2}:`, { x: MARGIN + 278, y: rowY, size: 8.5, font: fontBold, color: COLORS.muted });
    page.drawText(truncateToWidth(v2, fontRegular, 8.5, 134), { x: MARGIN + 372, y: rowY, size: 8.5, font: fontRegular, color: COLORS.ink });
    rowY -= 18;
  }
  y -= boxHeight + 12;

  // Overall summary strip (no percentage)
  const carryAll = collectCarryOvers(result.years || []);
  const overallHeight = 36;
  page.drawRectangle({
    x: MARGIN,
    y: y - overallHeight,
    width: CONTENT_W,
    height: overallHeight,
    color: COLORS.headerBg,
    borderColor: COLORS.line,
    borderWidth: 0.8
  });
  const cgpaText = result.overall?.cgpa !== null && result.overall?.cgpa !== undefined ? result.overall.cgpa.toFixed(2) : 'N/A';
  const creditsText = result.overall?.totalCreditsEarned ?? 'N/A';
  const carryText = result.overall?.totalCarryOvers ?? carryAll.length;
  const divisionText = result.overall?.division || 'N/A';

  page.drawText(`CGPA: ${cgpaText}`, { x: MARGIN + 12, y: y - 22, size: 10.5, font: fontBold, color: COLORS.ink });
  page.drawText(`Credits Earned: ${creditsText}`, { x: MARGIN + 125, y: y - 22, size: 9.5, font: fontBold, color: COLORS.ink });
  page.drawText(`Carry-Overs: ${carryText}`, { x: MARGIN + 265, y: y - 22, size: 9.5, font: fontBold, color: carryText > 0 ? COLORS.backInk : COLORS.passInk });
  page.drawText(truncateToWidth(`Division: ${safePdfText(divisionText, 24)}`, fontBold, 9.5, CONTENT_W - 384), {
    x: MARGIN + 376,
    y: y - 22,
    size: 9.5,
    font: fontBold,
    color: COLORS.ink
  });
  y -= overallHeight + 14;

  // Year-wise sections
  const years = Array.isArray(result.years) ? result.years : [];
  if (years.length === 0) {
    ensureSpace(32);
    page.drawText('No semester/year records were returned by the provider.', {
      x: MARGIN,
      y: y - 14,
      size: 9.5,
      font: fontRegular,
      color: COLORS.muted
    });
    y -= 28;
  }

  for (const yr of years) {
    ensureSpace(64);
    const ygpa = ygpaForYear(yr);
    const semLabel = Array.isArray(yr.semesters) && yr.semesters.length > 0 ? `Sem ${yr.semesters.join(', ')}` : `Year ${yr.year}`;
    const yearTitle = `Year ${yr.year} (${semLabel})  -  ${safePdfText(yr.session || 'Session N/A', 30)}`;

    page.drawRectangle({
      x: MARGIN,
      y: y - 24,
      width: CONTENT_W,
      height: 24,
      color: COLORS.ink
    });
    page.drawText(truncateToWidth(yearTitle, fontBold, 9.5, 290), {
      x: MARGIN + 10,
      y: y - 15,
      size: 9.5,
      font: fontBold,
      color: COLORS.white
    });
    const yearMetrics = `Result: ${safePdfText(yr.result || 'N/A', 12)}   SGPA: ${yr.sgpa !== null ? yr.sgpa.toFixed(2) : '-'}   YGPA: ${ygpa !== null ? ygpa.toFixed(2) : '-'}`;
    page.drawText(truncateToWidth(yearMetrics, fontBold, 8.5, CONTENT_W - 314), {
      x: MARGIN + 306,
      y: y - 15,
      size: 8.5,
      font: fontBold,
      color: COLORS.white
    });
    y -= 30;

    const metaParts = [];
    if (yr.marksObtained !== null && yr.marksTotal !== null) {
      metaParts.push(`Marks: ${yr.marksObtained}/${yr.marksTotal}`);
    }
    if (yr.audit) metaParts.push(`Audit: ${safePdfText(yr.audit, 20)}`);
    if (yr.dateOfDeclaration) metaParts.push(`Declared: ${safePdfText(yr.dateOfDeclaration, 20)}`);
    if (Array.isArray(yr.carryOver) && yr.carryOver.length > 0) {
      metaParts.push(`Carry-Over: ${yr.carryOver.map((c) => safePdfText(c, 16)).join(', ')}`);
    }
    if (metaParts.length > 0) {
      ensureSpace(18);
      page.drawText(truncateToWidth(metaParts.join('  |  '), fontRegular, 8, CONTENT_W - 8), {
        x: MARGIN + 4,
        y: y - 10,
        size: 8,
        font: fontRegular,
        color: COLORS.muted
      });
      y -= 16;
    }

    const subjects = Array.isArray(yr.subjects) ? yr.subjects : [];
    if (subjects.length === 0) {
      ensureSpace(20);
      page.drawText('Subject-wise breakdown not provided for this year.', {
        x: MARGIN + 6,
        y: y - 12,
        size: 8.5,
        font: fontRegular,
        color: COLORS.muted
      });
      y -= 22;
      continue;
    }

    const allMarksMissing = subjects.every((s) => s.internal === null && s.external === null && s.total === null);
    if (allMarksMissing) {
      ensureSpace(16);
      page.drawText('Marks not shown by AKTU (grades and credits only).', {
        x: MARGIN + 6,
        y: y - 10,
        size: 8,
        font: fontRegular,
        color: COLORS.accent
      });
      y -= 15;
    }

    // Table header
    const cols = [
      { label: 'Code', x: MARGIN + 4, w: 58 },
      { label: 'Subject', x: MARGIN + 64, w: 204 },
      { label: 'Type', x: MARGIN + 270, w: 50 },
      { label: 'Int', x: MARGIN + 324, w: 32 },
      { label: 'Ext', x: MARGIN + 358, w: 32 },
      { label: 'Tot', x: MARGIN + 392, w: 34 },
      { label: 'Cr', x: MARGIN + 428, w: 26 },
      { label: 'Grade', x: MARGIN + 456, w: 54 }
    ];

    ensureSpace(22);
    page.drawRectangle({
      x: MARGIN,
      y: y - 18,
      width: CONTENT_W,
      height: 18,
      color: COLORS.headerBg,
      borderColor: COLORS.line,
      borderWidth: 0.6
    });
    for (const col of cols) {
      page.drawText(col.label, { x: col.x, y: y - 12, size: 8, font: fontBold, color: COLORS.ink });
    }
    y -= 18;

    for (const subj of subjects) {
      ensureSpace(18);
      const isBack = subj.backPaper === true || String(subj.grade || '').toUpperCase() === 'F';
      page.drawRectangle({
        x: MARGIN,
        y: y - 17,
        width: CONTENT_W,
        height: 17,
        color: isBack ? COLORS.backBg : COLORS.white,
        borderColor: COLORS.line,
        borderWidth: 0.4
      });

      const textColor = isBack ? COLORS.backInk : COLORS.ink;
      const gradeDisplay = isBack && subj.grade ? `${subj.grade} (BACK)` : (subj.grade || '-');
      const rowValues = [
        subj.code || '-',
        subj.name || '-',
        subj.type || '-',
        formatNum(subj.internal),
        formatNum(subj.external),
        formatNum(subj.total),
        formatNum(subj.credits),
        gradeDisplay
      ];

      rowValues.forEach((val, idx) => {
        const col = cols[idx];
        page.drawText(truncateToWidth(val, isBack ? fontBold : fontRegular, 7.8, col.w - 4), {
          x: col.x,
          y: y - 11.5,
          size: 7.8,
          font: isBack ? fontBold : fontRegular,
          color: textColor
        });
      });
      y -= 17;
    }

    y -= 12;
  }

  // Disclaimer footer on every page
  const footerLine1 = 'Provisional - verify on official OneView. Generated by AKTU Notes, not an official AKTU document.';
  const footerLine2 = 'This copy expires on the server after 6 hours - download it to your phone now.';

  pages.forEach((p, idx) => {
    p.drawLine({
      start: { x: MARGIN, y: MARGIN + 28 },
      end: { x: PAGE_W - MARGIN, y: MARGIN + 28 },
      thickness: 0.6,
      color: COLORS.line
    });
    p.drawText(footerLine1, { x: MARGIN, y: MARGIN + 16, size: 7.5, font: fontRegular, color: COLORS.muted });
    p.drawText(footerLine2, { x: MARGIN, y: MARGIN + 5, size: 7.5, font: fontBold, color: COLORS.accent });
    p.drawText(`Page ${idx + 1} of ${pages.length}`, {
      x: PAGE_W - MARGIN - 54,
      y: MARGIN + 10,
      size: 7.5,
      font: fontRegular,
      color: COLORS.muted
    });
  });

  return Buffer.from(await doc.save());
}

/**
 * Generates and writes a provisional marksheet PDF strictly to os.tmpdir()/aktu-result-pdfs.
 * Cleans up partial files on failure and enforces temp-dir size/count limits.
 */
export async function writeResultPdfToTempFile(result, options = {}) {
  const dir = resolveTempPdfDir(options.dir);
  const ttlMs = options.ttlMs ?? RESULT_PDF_TTL_MS;
  const now = typeof options.now === 'function' ? options.now() : (options.now ?? Date.now());
  const pdfBytes = await buildResultPdfBytes(result);

  await mkdir(dir, { recursive: true });
  await enforceTempPdfCapacity({
    dir,
    maxFiles: options.maxFiles,
    maxBytes: options.maxBytes,
    incomingBytes: pdfBytes.length
  });

  const token = randomUUID().replace(/-/g, '').slice(0, 16);
  const fileName = `AKTU-Result-${result.rollNo}-${token}.pdf`;
  const targetPath = join(dir, fileName);
  const partPath = `${targetPath}.part`;

  try {
    await writeFile(partPath, pdfBytes);
    await rename(partPath, targetPath);
  } catch (error) {
    await rm(partPath, { force: true }).catch(() => {});
    await rm(targetPath, { force: true }).catch(() => {});
    throw error;
  }

  return {
    filePath: targetPath,
    fileName,
    downloadFilename: `AKTU-Result-${result.rollNo}.pdf`,
    size: pdfBytes.length,
    expiresAt: new Date(now + ttlMs).toISOString()
  };
}
