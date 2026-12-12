import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';
import type { AvatarId } from '../services/avatars';

const people = {
  reader: { background: '#DCE3FF', skin: '#9B572F', hair: '#211B2B', shirt: '#4452A4', cap: 'M9 17c0-7 4-10 9-10 5 0 9 4 9 10-5 0-9-2-11-5-2 3-4 4-7 5Z' },
  artist: { background: '#F8DEE9', skin: '#E8A676', hair: '#512D4B', shirt: '#963E64', cap: 'M8 19V15c0-6 4-9 10-9s10 3 10 9v4l-4-5-9-3-5 5v3Z' },
  explorer: { background: '#D7F2E7', skin: '#BE7753', hair: '#243D35', shirt: '#2D7058', cap: 'M8 14h20v3H8zm4-4c1-3 10-4 12 0l1 4H11Z' }
};

const animals = {
  cat: { background: '#E7DDFA', fur: '#8060B4', ears: 'M8 17 7 7l9 5m12 5 1-10-9 5', muzzle: '#E8CFF0' },
  fox: { background: '#FCE1CD', fur: '#B94D25', ears: 'M8 18 6 6l11 7m11 5 2-12-11 7', muzzle: '#FFF2DC' },
  bear: { background: '#F1E2D1', fur: '#856142', ears: 'M8 17a5 5 0 1 1 5-7m10 0a5 5 0 1 1 5 7', muzzle: '#F1D2A5' }
};

export default function ProfileAvatar({ id, size }: { id: Exclude<AvatarId, 'initials'>; size: number }) {
  if (id === 'reader' || id === 'artist' || id === 'explorer') {
    const person = people[id];
    return (
      <Svg width={size} height={size} viewBox="0 0 36 36">
        <Circle cx={18} cy={18} r={18} fill={person.background} />
        <Path d="M7 31c2-6 6-8 11-8s9 2 11 8a18 18 0 0 1-22 0Z" fill={person.shirt} />
        <Circle cx={18} cy={17} r={8} fill={person.skin} />
        <Path d={person.cap} fill={person.hair} />
        <Path d="M14 18h.1m7.9 0h.1m-6 3c1 1 3 1 4 0" fill="none" stroke="#211725" strokeWidth={1.3} strokeLinecap="round" />
      </Svg>
    );
  }
  const animal = animals[id];
  return (
    <Svg width={size} height={size} viewBox="0 0 36 36">
      <Circle cx={18} cy={18} r={18} fill={animal.background} />
      <Path d={animal.ears} fill={animal.fur} stroke={animal.fur} strokeWidth={2} strokeLinejoin="round" />
      <Circle cx={18} cy={19} r={11} fill={animal.fur} />
      <Path d="M8.5 22c3-1 6-.2 9.5 2 3.5-2.2 6.5-3 9.5-2a10 10 0 0 1-19 0Z" fill={animal.muzzle} />
      <Path d="M13 18h.1m9.9 0h.1m-6 4 1 1 1-1" fill="none" stroke="#271722" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
