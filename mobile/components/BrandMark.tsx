import React from 'react';
import Svg, { Path, Rect, Text as SvgText } from 'react-native-svg';
import type { ThemeMode } from '../services/theme';

export type BrandMarkVariant = 'auto' | 'primary' | 'onDark' | 'monoBlack' | 'monoWhite';

const PALETTES = {
  primary: {
    tile: '#0F1115',
    letter: '#FFFFFF',
    notes: '#D97706',
    apage: '#FFFFFF',
    flap: '#F4F5F7',
    bar: '#D97706'
  },
  onDark: {
    tile: '#151517',
    letter: '#FFFFFF',
    notes: '#F59E0B',
    apage: '#FFFFFF',
    flap: '#D1D5DB',
    bar: '#F59E0B'
  },
  monoBlack: {
    tile: '#0F1115',
    letter: '#FFFFFF',
    notes: '#FFFFFF',
    apage: '#FFFFFF',
    flap: '#F4F5F7',
    bar: '#0F1115'
  },
  monoWhite: {
    tile: '#FFFFFF',
    letter: '#0F1115',
    notes: '#0F1115',
    apage: '#0F1115',
    flap: '#F4F5F7',
    bar: '#FFFFFF'
  }
} as const;

export const BrandMark = React.memo(function BrandMark({
  size = 46,
  theme = 'light',
  variant = 'auto',
  fallback
}: {
  size?: number;
  theme?: ThemeMode;
  variant?: BrandMarkVariant;
  fallback?: boolean;
}) {
  const resolved = variant === 'auto' ? (theme === 'dark' ? 'onDark' : 'primary') : variant;
  const colors = PALETTES[resolved];
  const useFallback = fallback ?? size < 32;

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      accessible
      accessibilityRole="image"
      accessibilityLabel="AKTU Notes"
    >
      <Rect
        width="512"
        height="512"
        rx="116"
        fill={colors.tile}
        stroke={resolved === 'onDark' ? 'rgba(255,255,255,0.14)' : 'none'}
        strokeWidth={resolved === 'onDark' ? 12 : 0}
      />
      {useFallback ? (
        <>
          <Path d="M256 118 L358 394 H318 L256 238 L194 394 H154 Z" fill={colors.apage} />
          <Path d="M278 158 L302 208 H264 Z" fill={colors.flap} />
          <Rect x="192" y="302" width="128" height="26" fill={colors.bar} />
        </>
      ) : (
        <>
          <Path d="M155 200 L184 268 H170 L155 232 L140 268 H126 Z" fill={colors.apage} />
          <Path d="M161 214 L170 232 H156 Z" fill={colors.flap} />
          <Rect x="131" y="250" width="48" height="9" fill={colors.bar} />
          <SvgText
            x="192"
            y="268"
            fontFamily="PlusJakartaSans_800ExtraBold"
            fontSize={90}
            fontWeight="800"
            fill={colors.letter}
          >
            KTU
          </SvgText>
          <SvgText
            x="262"
            y="340"
            textAnchor="middle"
            fontFamily="PlusJakartaSans_800ExtraBold"
            fontSize={50}
            fontWeight="800"
            letterSpacing={13}
            fill={colors.notes}
          >
            NOTES
          </SvgText>
        </>
      )}
    </Svg>
  );
});
