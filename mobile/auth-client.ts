import { createAuthClient } from 'better-auth/react';
import { emailOTPClient } from 'better-auth/client/plugins';
import { expoClient } from '@better-auth/expo/client';
import * as SecureStore from 'expo-secure-store';

export const apiURL = process.env.EXPO_PUBLIC_API_URL;
if (!apiURL) throw new Error('Set EXPO_PUBLIC_API_URL in mobile/.env');
const origin = new URL(apiURL);
if (origin.username || origin.password || origin.search || origin.hash || origin.pathname !== '/' || !['https:', 'http:'].includes(origin.protocol)) throw new Error('EXPO_PUBLIC_API_URL must be a backend origin.');
if (!__DEV__ && origin.protocol !== 'https:') throw new Error('Production API access requires HTTPS.');
export const authClient = createAuthClient({
  baseURL: apiURL,
  plugins: [expoClient({ scheme: 'aktunotes', storagePrefix: 'aktu-notes', storage: SecureStore }), emailOTPClient()]
});
