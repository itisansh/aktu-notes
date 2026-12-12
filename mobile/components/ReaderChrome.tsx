import React from 'react';
import { StyleSheet, View } from 'react-native';
import IconButton from './IconButton';
import { BackIcon, FullscreenIcon } from './StudyArtwork';
import { Text } from './Typography';
import type { ThemePalette } from '../services/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function ReaderHeader({ title, subtitle, palette, onBack, disabled, children }: {
  title: string; subtitle?: string; palette: ThemePalette; onBack: () => void;
  disabled?: boolean; children?: React.ReactNode;
}) {
  return (
    <View style={[s.row, { backgroundColor: palette.panel }]}>
      <IconButton label="Back" palette={palette} disabled={disabled} onPress={onBack}
        icon={color => <BackIcon color={color} />} />
      <View style={s.titleArea}>
        <Text numberOfLines={1} style={[s.title, { color: palette.text }]}>{title}</Text>
        {!!subtitle && <Text numberOfLines={1} style={[s.subtitle, { color: palette.muted }]}>{subtitle}</Text>}
      </View>
      {children}
    </View>
  );
}

export function ReaderToolbar({ palette, children }: { palette: ThemePalette; children: React.ReactNode }) {
  return <View style={[s.row, s.toolbar, { backgroundColor: palette.panel }]}>{children}</View>;
}

export function ReaderFullscreenExit({ palette, onPress }: { palette: ThemePalette; onPress: () => void }) {
  const insets = useSafeAreaInsets();
  return <View style={{ position: 'absolute', right: insets.right + 12, bottom: insets.bottom + 12 }}>
    <IconButton label="Exit fullscreen" palette={palette} onPress={onPress}
      icon={color => <FullscreenIcon active color={color} />} />
  </View>;
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
  titleArea: { flex: 1, minWidth: 0 },
  title: { fontSize: 14, fontWeight: '800' },
  subtitle: { fontSize: 11, marginTop: 2 },
  toolbar: { width: '100%', maxWidth: 660, alignSelf: 'center', justifyContent: 'center', flexWrap: 'wrap' }
});
