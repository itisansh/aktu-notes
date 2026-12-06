import { createAuthClient } from 'better-auth/react';
import { emailOTPClient } from 'better-auth/client/plugins';
import { expoClient } from '@better-auth/expo/client';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

const DEFAULT_API_URL = 'https://api.aktunotes.itsansh.xyz';
const rawApiURL = process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_URL;

// Never throw at import time: a bad EXPO_PUBLIC_API_URL used to kill the
// whole app on launch in production (no error screen, just open-and-close).
// Fall back to the default origin and let the UI show the problem instead.
export let apiUrlError: string | null = null;
let origin: URL;
try {
  const parsed = new URL(rawApiURL);
  if (
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    parsed.pathname !== '/' ||
    !['https:', 'http:'].includes(parsed.protocol) ||
    (!__DEV__ && parsed.protocol !== 'https:')
  ) {
    throw new Error('EXPO_PUBLIC_API_URL must be a bare https origin.');
  }
  origin = parsed;
} catch (error) {
  apiUrlError = error instanceof Error ? error.message : 'Invalid EXPO_PUBLIC_API_URL.';
  if (__DEV__) console.warn(`[auth] ${apiUrlError} Falling back to ${DEFAULT_API_URL}.`);
  origin = new URL(DEFAULT_API_URL);
}

const rawScheme = Constants.expoConfig?.scheme;
const appScheme = ((Array.isArray(rawScheme) ? rawScheme[0] : rawScheme) || 'aktunotes')
  .trim()
  .replace(/:\/\/.*$/, '');

export const apiURL = origin.origin;
export const authClient = createAuthClient({
  baseURL: apiURL,
  plugins: [
    expoClient({
      scheme: appScheme,
      storagePrefix: 'aktu-notes',
      storage: SecureStore
    }),
    emailOTPClient()
  ]
});
