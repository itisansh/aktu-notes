import React from 'react';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';

export function StudyIcon({ paper = false }: { paper?: boolean }) {
  return <Svg width={21} height={21} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><Path d={paper ? 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5' : 'M4 4h6c2 0 2 1 2 2v15c0-2-2-3-4-3H4zM20 4h-6c-2 0-2 1-2 2v15c0-2 2-3 4-3h4z'} /></Svg>;
}

export function DownloadIcon({ color = '#0F1115', size = 20 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M12 4v11" />
      <Path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
      <Path d="M4 17.5v1A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5v-1" />
    </Svg>
  );
}

export function DownloadedIcon({ color = '#15803D', size = 20 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx={12} cy={12} r={9} />
      <Path d="m8.5 12.2 2.4 2.4 4.8-5.1" />
    </Svg>
  );
}

export function TrashIcon({ color = '#B91C1C', size = 19 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M4 7h16" />
      <Path d="M10 11v6M14 11v6" />
      <Path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
      <Path d="M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3" />
    </Svg>
  );
}

export function BackIcon({ color = '#0F1115', size = 20 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="m15 18-6-6 6-6" />
    </Svg>
  );
}

export function BookmarkIcon({ color = '#0F1115', filled = false, size = 19 }: { color?: string; filled?: boolean; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? color : 'none'} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M6 4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17l-6-3.8L6 21V4z" />
    </Svg>
  );
}

export function LockIcon({ color = '#B45309', size = 16 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Rect x={5} y={11} width={14} height={10} rx={2.5} />
      <Path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
    </Svg>
  );
}
export function UserIcon({ color = '#0F1115', size = 20 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx={12} cy={8} r={4} />
      <Path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
    </Svg>
  );
}
export function CalendarIcon({ color = '#0F1115', size = 20 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Rect x={3} y={4} width={18} height={17} rx={2} />
      <Path d="M3 9h18M8 2v4M16 2v4" />
    </Svg>
  );
}
export function MoonIcon({ color = '#0F1115', size = 20 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M20 13.5A8.5 8.5 0 1 1 10.5 4a7 7 0 0 0 9.5 9.5Z" />
    </Svg>
  );
}
export function ReadingArtwork({ alternate }: { alternate: boolean }) {
  return <Svg width="100%" height="100%" viewBox="0 0 252 158" style={{ position: 'absolute', opacity: .55 }} fill="none" stroke="rgba(255,255,255,.4)" strokeWidth={1.2}>
    {alternate ? <><Path d="M28 30 8 52l20 22M84 30l20 22-20 22M62 24 50 82" /><Circle cx={196} cy={52} r={24} /><Path d="M196 40v12l9 7" /></> : <><Ellipse cx={66} cy={34} rx={34} ry={10} /><Path d="M32 34v40c0 6 15 10 34 10s34-4 34-10V34M32 54c0 6 15 10 34 10s34-4 34-10M150 22h76M150 40h58M150 58h66" /></>}
  </Svg>;
}
export function GoogleMark() {
  return <Svg width={16} height={16} viewBox="0 0 24 24"><Path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.1h6.5c-.1 1.1-.8 2.7-2.4 3.8l3.7 2.9c2.3-2.1 3.7-5.2 3.7-8.6Z" /><Path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.7-2.9c-1 .7-2.4 1.2-4.2 1.2-3.2 0-5.9-2.1-6.8-5.1L1.3 17.2C3.3 21.2 7.3 24 12 24Z" /><Path fill="#FBBC05" d="M5.2 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3L1.3 6.8C.5 8.4 0 10.1 0 12s.5 3.6 1.3 5.2l3.9-2.9Z" /><Path fill="#EA4335" d="M12 4.7c1.8 0 3 .8 3.7 1.4l3.3-3.2C17.9 1.1 15.2 0 12 0 7.3 0 3.3 2.8 1.3 6.8l3.9 2.9c.9-2.9 3.6-5 6.8-5Z" /></Svg>;
}
