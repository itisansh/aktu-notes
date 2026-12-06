import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Text } from './Typography';

export default function Action({ label, onPress, disabled = false, secondary = false }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button, secondary && s.secondary, disabled && s.disabled]}><Text style={[s.label, secondary && s.dark]}>{label}</Text></Pressable>;
}
const s = StyleSheet.create({ button: { backgroundColor: '#17191C', minHeight: 44, paddingHorizontal: 15, paddingVertical: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }, secondary: { backgroundColor: '#E8EBEF' }, disabled: { opacity: .45 }, label: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 }, dark: { color: '#17191C' } });
