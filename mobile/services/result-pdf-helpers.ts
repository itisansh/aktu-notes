import { parseResultApiError, ResultApiError } from './result-api-helpers.ts';
import type { RawResultErrorBody } from './result-api-helpers.ts';

export type ClassifiedResultPdfResponse =
  | {
      kind: 'direct';
      directUrl: string;
      expiresIn: string;
    }
  | {
      kind: 'temp-pdf';
      expiresAt: string | null;
    };

/**
 * Builds the standard downloadable filename for a roll number's marksheet PDF.
 */
export function buildResultPdfFilename(rollNo: string): string {
  return `AKTU-Result-${rollNo.trim()}.pdf`;
}

/**
 * Reads an HTTP header case-insensitively from a plain object or key-value map.
 */
export function readHeaderCaseInsensitive(
  headers: Record<string, unknown> | null | undefined,
  headerName: string
): string | null {
  if (!headers || typeof headers !== 'object') return null;
  const target = headerName.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target && typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return null;
}

function tryParseJsonBody(bodyText: string | undefined): Record<string, unknown> | null {
  if (!bodyText || !bodyText.trim()) return null;
  try {
    const parsed = JSON.parse(bodyText);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Classifies a /api/result/no-dob/pdf HTTP response into directUrl, temp PDF, or ResultApiError.
 */
export function classifyResultPdfResponse({
  status,
  headers,
  bodyText
}: {
  status: number;
  headers?: Record<string, unknown> | null;
  bodyText?: string;
}): ClassifiedResultPdfResponse {
  const contentType = (readHeaderCaseInsensitive(headers, 'content-type') || '').toLowerCase();
  const expiresAt = readHeaderCaseInsensitive(headers, 'x-temp-file-expires-at');
  const parsedJson = tryParseJsonBody(bodyText);

  if (status < 200 || status >= 300) {
    throw parseResultApiError(
      status,
      parsedJson as RawResultErrorBody | null,
      'Could not download result PDF right now. Try official View Result.'
    );
  }

  if (contentType.includes('application/json') || (parsedJson && 'directUrl' in parsedJson)) {
    const directUrl = typeof parsedJson?.directUrl === 'string' ? parsedJson.directUrl.trim() : '';
    if (!directUrl) {
      throw new ResultApiError(502, 'INVALID_PDF_RESPONSE', 'Result link was missing from server response.');
    }
    const expiresIn =
      typeof parsedJson?.expiresIn === 'string' && parsedJson.expiresIn.trim()
        ? parsedJson.expiresIn.trim()
        : 'use now';
    return {
      kind: 'direct',
      directUrl,
      expiresIn
    };
  }

  if (contentType.includes('application/pdf')) {
    return {
      kind: 'temp-pdf',
      expiresAt
    };
  }

  throw new ResultApiError(
    502,
    'INVALID_PDF_RESPONSE',
    'Server returned an unexpected response instead of a PDF.'
  );
}

/**
 * Formats the 6-hour ephemeral temp copy notice shown in the PDF modal.
 */
export function formatTempPdfExpiryBanner(expiresAt: string | null | undefined): string {
  const base = 'Server copy expires in 6h — save it to your phone now';
  if (!expiresAt) return base;
  const parsed = new Date(expiresAt);
  if (Number.isNaN(parsed.getTime())) return base;
  return `${base} (${parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`;
}
