import LoadingIndicator from './LoadingIndicator';
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import type { ThemePalette } from '../services/theme';

type IconButtonProps = {
  label: string;
  icon: (color: string) => React.ReactNode;
  onPress: () => void;
  palette: ThemePalette;
  disabled?: boolean;
  loading?: boolean;
  selected?: boolean;
};

export default function IconButton({
  label, icon, onPress, palette, disabled = false, loading = false, selected
}: IconButtonProps) {
  const unavailable = disabled || loading;
  const color = selected ? palette.inkText : palette.text;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: unavailable, busy: loading, selected }}
      disabled={unavailable}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        {
          backgroundColor: selected ? palette.ink : palette.cardAlt,
          borderColor: selected ? palette.ink : palette.lineSoft
        },
        disabled && s.disabled,
        pressed && !unavailable && s.pressed
      ]}
    >
      {loading ? <LoadingIndicator accessible={false} size="small" color={color} /> : icon(color)}
    </Pressable>
  );
}

const s = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.76 }
});
