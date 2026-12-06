import { createAuthClient } from 'better-auth/react';
import { emailOTPClient } from 'better-auth/client/plugins';
import { expoClient } from '@better-auth/expo/client';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

const DEFAULT_API_URL = 'https://api.aktunotes.itsansh.xyz';
const rawApiURL = process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_URL;
const origin = new URL(rawApiURL);
if (origin.username || origin.password || origin.search || origin.hash || origin.pathname !== '/' || !['https:', 'http:'].includes(origin.protocol)) {
  throw new Error('EXPO_PUBLIC_API_URL must be a backend origin.');
}
if (!__DEV__ && origin.protocol !== 'https:') {
  throw new Error('Production API access requires HTTPS.');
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
