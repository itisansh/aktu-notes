import React from 'react';
import ResourceWebViewScreen from './ResourceWebViewScreen';
import { OFFICIAL_RESULT_URL } from '../services/resources';
import type { ThemeMode } from '../services/theme';

export default function ResultsScreen({ theme, online, onClose }: {
  theme: ThemeMode;
  online: boolean;
  onClose: () => void;
}) {
  return (
    <ResourceWebViewScreen
      theme={theme}
      title="Check AKTU Result"
      url={OFFICIAL_RESULT_URL}
      preferBrowser={online}
      note={online ? 'Enter your details and complete the CAPTCHA on AKTU’s official portal.' : 'Connect to the internet to check your AKTU result.'}
      backLabel="Back"
      onClose={onClose}
    />
  );
}
