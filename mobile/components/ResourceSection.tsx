import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Typography';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';

/**
 * Section container displaying a header ("Study", "Exams", "Fees & Help")
 * and a vertical list of ResourceCard rows.
 */
export default function ResourceSection({
  title,
  theme,
  children
}: {
  title: string;
  theme: ThemeMode;
  children: React.ReactNode;
}) {
  const palette = getTheme(theme);

  return (
    <View style={s.section}>
      <Text style={[s.heading, { color: palette.muted }]}>{title}</Text>
      <View style={s.list}>{children}</View>
    </View>
  );
}

const s = StyleSheet.create({
  section: {
    gap: 10
  },
  heading: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.4,
    paddingHorizontal: 2
  },
  list: {
    gap: 10
  }
});
