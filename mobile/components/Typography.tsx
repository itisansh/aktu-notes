import React, { forwardRef } from 'react';
import { Text as NativeText, TextInput as NativeInput, StyleSheet } from 'react-native';
import type { TextProps, TextInputProps } from 'react-native';

const families: Record<number, string> = {
  400: 'Manrope_400Regular',
  500: 'Manrope_500Medium',
  600: 'Manrope_600SemiBold',
  700: 'Manrope_700Bold',
  800: 'Manrope_800ExtraBold'
};
function font(style: TextProps['style']) {
  const value = StyleSheet.flatten(style) || {};
  const weight = value.fontWeight === 'bold' ? 700 : Number(value.fontWeight) || 400;
  const bundledWeight = Math.min(800, Math.max(400, Math.round(weight / 100) * 100));
  return { fontFamily: value.fontFamily || families[bundledWeight], fontWeight: 'normal' as const };
}
export function Text({ style, ...props }: TextProps) { return <NativeText {...props} style={[style, font(style)]} />; }
export const TextInput = forwardRef<NativeInput, TextInputProps>(function TextInput({ style, ...props }, ref) { return <NativeInput ref={ref} {...props} style={[style, font(style)]} />; });
