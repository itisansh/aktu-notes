import React from 'react';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

export function StudyIcon({ paper = false }: { paper?: boolean }) {
  return <Svg width={21} height={21} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><Path d={paper ? 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5' : 'M4 4h6c2 0 2 1 2 2v15c0-2-2-3-4-3H4zM20 4h-6c-2 0-2 1-2 2v15c0-2 2-3 4-3h4z'} /></Svg>;
}
export function ReadingArtwork({ alternate }: { alternate: boolean }) {
  return <Svg width="100%" height="100%" viewBox="0 0 252 158" style={{ position: 'absolute', opacity: .55 }} fill="none" stroke="rgba(255,255,255,.4)" strokeWidth={1.2}>
    {alternate ? <><Path d="M28 30 8 52l20 22M84 30l20 22-20 22M62 24 50 82" /><Circle cx={196} cy={52} r={24} /><Path d="M196 40v12l9 7" /></> : <><Ellipse cx={66} cy={34} rx={34} ry={10} /><Path d="M32 34v40c0 6 15 10 34 10s34-4 34-10V34M32 54c0 6 15 10 34 10s34-4 34-10M150 22h76M150 40h58M150 58h66" /></>}
  </Svg>;
}
export function GoogleMark() {
  return <Svg width={16} height={16} viewBox="0 0 24 24"><Path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.1h6.5c-.1 1.1-.8 2.7-2.4 3.8l3.7 2.9c2.3-2.1 3.7-5.2 3.7-8.6Z" /><Path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.7-2.9c-1 .7-2.4 1.2-4.2 1.2-3.2 0-5.9-2.1-6.8-5.1L1.3 17.2C3.3 21.2 7.3 24 12 24Z" /><Path fill="#FBBC05" d="M5.2 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3L1.3 6.8C.5 8.4 0 10.1 0 12s.5 3.6 1.3 5.2l3.9-2.9Z" /><Path fill="#EA4335" d="M12 4.7c1.8 0 3 .8 3.7 1.4l3.3-3.2C17.9 1.1 15.2 0 12 0 7.3 0 3.3 2.8 1.3 6.8l3.9 2.9c.9-2.9 3.6-5 6.8-5Z" /></Svg>;
}
