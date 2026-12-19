import React from 'react';
import Svg, { Path } from 'react-native-svg';

// A shared 24-unit grid keeps the Settings rows visually aligned.
const paths = {
  appearance: 'M12 3a9 9 0 0 0 0 18h1a2 2 0 0 0 1.6-3.2 2 2 0 0 1 1.6-3.2H18c5 0 4-11.6-6-11.6Z M7 12h.2 M9 8h.2 M13 7h.2 M17 10h.2',
  notices: 'M5 16h14l-1.5-3V9a5.5 5.5 0 0 0-11 0v4L5 16Z M10 19a2.3 2.3 0 0 0 4 0',
  password: 'M13 6a5.2 5.2 0 1 1-1 7L5 20H3v-3l7-7a5 5 0 0 1 3-4Z M16 9h.3',
  signIn: 'M14 4h5v16h-5 M3 12h11 M10 8l4 4-4 4',
  signOut: 'M10 4H5v16h5 M10 12h11 M17 8l4 4-4 4',
  updates: 'M20 10a8 8 0 0 0-14-3L4 9 M4 4v5h5 M4 14a8 8 0 0 0 14 3l2-2 M20 20v-5h-5',
  install: 'M12 3v11 M8 10l4 4 4-4 M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
  safety: 'M12 3l8 3v5q0 6-8 10-8-4-8-10V6Z M9 12l2 2 4-4',
  protect: 'M12 3l8 3v5q0 6-8 10-8-4-8-10V6Z M10 9l5 3-5 3Z',
  verify: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z M8 12l3 3 5-6',
  contributors: 'M12 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z M2 19q0-5 6.5-5t6.5 5 M16 5a3.3 3.3 0 0 1 0 6.5 M17 14q5 .5 5 5',
  privacy: 'M7 10V8a5 5 0 0 1 10 0v2 M6 10h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1Z M12 14v2',
  copyright: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z M15 9a4.2 4.2 0 1 0 0 6',
  guide: 'M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1Z M12 6v14'
};

export type SettingsGlyph = keyof typeof paths;

export function SettingsIcon({ name, color }: { name: SettingsGlyph; color: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color}
      strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" accessible={false}>
      <Path d={paths[name]} />
    </Svg>
  );
}
