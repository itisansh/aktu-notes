import { ResultApiError } from './result-api-helpers.ts';

export const DOB_STORAGE_KEY = 'aktu_notes_result_dob_v1';
export const DOB_REGEX = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const MIN_DOB_YEAR = 1950;

export interface SecureKeyValueStore {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

/**
 * Strips non-digit characters and formats user input as DD/MM/YYYY.
 */
export function sanitizeDobInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/**
 * Validates a calendar date in DD/MM/YYYY format within realistic bounds.
 */
export function validateDob(
  raw: unknown,
  now: Date = new Date()
): { valid: boolean; dob: string; error: string | null } {
  const dob = typeof raw === 'string' ? raw.trim() : '';
  const match = DOB_REGEX.exec(dob);
  if (!match) {
    return {
      valid: false,
      dob,
      error: 'Enter date of birth in DD/MM/YYYY format.'
    };
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const currentYear = now.getUTCFullYear();

  if (year < MIN_DOB_YEAR || year > currentYear || month < 1 || month > 12 || day < 1 || day > 31) {
    return {
      valid: false,
      dob,
      error: 'Enter a valid date of birth (DD/MM/YYYY).'
    };
  }

  const candidateUtc = Date.UTC(year, month - 1, day);
  const parsed = new Date(candidateUtc);
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return {
      valid: false,
      dob,
      error: 'Enter a valid calendar date (DD/MM/YYYY).'
    };
  }

  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (candidateUtc > todayUtc) {
    return {
      valid: false,
      dob,
      error: 'Date of birth cannot be in the future.'
    };
  }

  return { valid: true, dob, error: null };
}

/**
 * Masks DOB before any diagnostic output so personal birthdates are never exposed.
 */
export function maskDob(raw: unknown): string {
  const checked = validateDob(raw);
  if (!checked.valid) return '**/**/****';
  return `**/**/${checked.dob.slice(-4)}`;
}

/**
 * Converts internal API/provider errors into opaque, user-friendly result guidance
 * without exposing backend architecture or data sources.
 */
export function formatUserFacingResultError(error: unknown): string {
  if (error instanceof ResultApiError) {
    if (error.code === 'RATE_LIMITED' || error.code === 'INVALID_ROLL') {
      return error.message;
    }
    if (error.code === 'NO_RESULT') {
      return 'No result was found for this roll number. Verify the number or open the AKTU Result Portal below.';
    }
    if (error.code === 'TIMEOUT' || error.code === 'NETWORK_ERROR') {
      return 'Connection timed out. Check your internet or open the AKTU Result Portal below.';
    }
  }
  return 'Instant result summary is unavailable right now. Open the AKTU Result Portal below.';
}

/**
 * Crash-safe local repository for storing the student's optional DOB on-device only.
 * Never throws on storage failure so UI actions stay responsive.
 */
export class ResultDobStore {
  private storage: SecureKeyValueStore;
  private key: string;

  constructor(storage: SecureKeyValueStore, key: string = DOB_STORAGE_KEY) {
    this.storage = storage;
    this.key = key;
  }

  async loadDob(): Promise<string> {
    try {
      const stored = await this.storage.getItemAsync(this.key);
      if (!stored) return '';
      const checked = validateDob(stored);
      return checked.valid ? checked.dob : '';
    } catch {
      return '';
    }
  }

  async saveDob(rawDob: string): Promise<{ saved: boolean; dob: string; error: string | null }> {
    const checked = validateDob(rawDob);
    if (!checked.valid) {
      return { saved: false, dob: '', error: checked.error };
    }
    try {
      await this.storage.setItemAsync(this.key, checked.dob);
      return { saved: true, dob: checked.dob, error: null };
    } catch {
      return {
        saved: false,
        dob: checked.dob,
        error: 'Could not save date of birth on this device right now.'
      };
    }
  }

  async clearDob(): Promise<void> {
    try {
      await this.storage.deleteItemAsync(this.key);
    } catch {
      // Non-fatal local storage cleanup.
    }
  }
}
