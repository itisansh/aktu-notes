import React, { forwardRef } from 'react';
import { Text as NativeText, TextInput as NativeInput, StyleSheet } from 'react-native';
import type { TextProps, TextInputProps, TextStyle } from 'react-native';

const families: Record<number, string> = {
  400: 'PlusJakartaSans_400Regular',
  500: 'PlusJakartaSans_500Medium',
  600: 'PlusJakartaSans_600SemiBold',
  700: 'PlusJakartaSans_700Bold',
  800: 'PlusJakartaSans_800ExtraBold'
};

type ResolvedFont = { fontFamily: string; fontWeight: 'normal'; includeFontPadding: false };

const resolvedByNumber = new Map<number, ResolvedFont>();
const resolvedByObject = new WeakMap<object, ResolvedFont>();

const prebuiltFonts: Record<number, ResolvedFont> = {
  400: { fontFamily: families[400], fontWeight: 'normal', includeFontPadding: false },
  500: { fontFamily: families[500], fontWeight: 'normal', includeFontPadding: false },
  600: { fontFamily: families[600], fontWeight: 'normal', includeFontPadding: false },
  700: { fontFamily: families[700], fontWeight: 'normal', includeFontPadding: false },
  800: { fontFamily: families[800], fontWeight: 'normal', includeFontPadding: false }
};

function resolveFromFlat(value: TextStyle | undefined): ResolvedFont {
  if (value?.fontFamily) {
    return { fontFamily: value.fontFamily, fontWeight: 'normal', includeFontPadding: false };
  }
  const weight = value?.fontWeight === 'bold' ? 700 : Number(value?.fontWeight) || 400;
  const bundledWeight = Math.min(800, Math.max(400, Math.round(weight / 100) * 100));
  return prebuiltFonts[bundledWeight];
}

function font(style: TextProps['style']): ResolvedFont {
  if (!style || typeof style === 'boolean' || typeof style === 'string') return prebuiltFonts[400];
  if (typeof style === 'number') {
    const cached = resolvedByNumber.get(style);
    if (cached) return cached;
    const resolved = resolveFromFlat(StyleSheet.flatten(style));
    resolvedByNumber.set(style, resolved);
    return resolved;
  }
  if (!Array.isArray(style)) {
    const styleObj = style as TextStyle;
    const cached = resolvedByObject.get(styleObj);
    if (cached) return cached;
    const resolved = resolveFromFlat(styleObj);
    resolvedByObject.set(styleObj, resolved);
    return resolved;
  }
  if (style.length === 2) {
    const second = style[1];
    if (
      second &&
      typeof second === 'object' &&
      !Array.isArray(second) &&
      (second as TextStyle).fontWeight === undefined &&
      (second as TextStyle).fontFamily === undefined
    ) {
      return font(style[0] as TextProps['style']);
    }
  }
  return resolveFromFlat(StyleSheet.flatten(style));
}

export function Text({ style, ...props }: TextProps) {
  return <NativeText {...props} style={[style, font(style)]} />;
}

export const TextInput = forwardRef<NativeInput, TextInputProps>(function TextInput({ style, ...props }, ref) {
  return <NativeInput ref={ref} {...props} style={[style, font(style)]} />;
});
