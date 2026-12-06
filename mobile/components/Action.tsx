import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Text } from './Typography';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';

const Action = React.memo(function Action({
  label,
  onPress,
  disabled = false,
  secondary = false,
  theme = 'light'
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
  theme?: ThemeMode;
}) {
  const palette = getTheme(theme);
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        { backgroundColor: secondary ? palette.cardAlt : palette.ink },
        secondary && { borderWidth: 1, borderColor: palette.lineSoft },
        pressed && !disabled && { opacity: 0.78 },
        disabled && s.disabled
      ]}
    >
      <Text style={[s.label, { color: secondary ? palette.text : palette.inkText }]}>{label}</Text>
    </Pressable>
  );
});

export default Action;

const s = StyleSheet.create({
  button: {
    minHeight: 44,
    paddingHorizontal: 15,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  disabled: {
    opacity: 0.45
  },
  label: {
    fontWeight: '700',
    fontSize: 14
  }
});
