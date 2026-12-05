import { createAuthClient } from 'better-auth/react';
import { expoClient } from '@better-auth/expo/client';
import * as SecureStore from 'expo-secure-store';

export const apiURL = process.env.EXPO_PUBLIC_API_URL;
if (!apiURL) throw new Error('Set EXPO_PUBLIC_API_URL in mobile/.env');
export const authClient = createAuthClient({
  baseURL: apiURL,
  plugins: [expoClient({ scheme: 'aktunotes', storagePrefix: 'aktu-notes', storage: SecureStore })]
});
