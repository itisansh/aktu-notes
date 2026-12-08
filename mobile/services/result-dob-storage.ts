import * as SecureStore from 'expo-secure-store';
import { ResultDobStore } from './result-dob.ts';

const dobStore = new ResultDobStore({
  getItemAsync: (key) => SecureStore.getItemAsync(key),
  setItemAsync: (key, value) => SecureStore.setItemAsync(key, value),
  deleteItemAsync: (key) => SecureStore.deleteItemAsync(key)
});

/**
 * Loads the student's locally stored DOB (if valid) without throwing on storage errors.
 */
export async function loadSavedDob(): Promise<string> {
  return dobStore.loadDob();
}

/**
 * Validates and persists the student's DOB on-device via SecureStore.
 */
export async function saveSavedDob(rawDob: string): Promise<{ saved: boolean; dob: string; error: string | null }> {
  return dobStore.saveDob(rawDob);
}

/**
 * Clears any locally saved DOB from SecureStore.
 */
export async function clearSavedDob(): Promise<void> {
  return dobStore.clearDob();
}
