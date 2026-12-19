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
    <View style={[s.row, { backgroundColor: palette.card, borderBottomWidth: 1, borderColor: palette.lineSoft }]}>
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
  return <View style={[s.row, s.toolbar, { backgroundColor: palette.card, borderTopWidth: 1, borderColor: palette.lineSoft }]}>{children}</View>;
}

export function ReaderFullscreenExit({ palette, onPress, bottomOffset }: {
  palette: ThemePalette; onPress: () => void; bottomOffset?: number;
}) {
  const insets = useSafeAreaInsets();
  return <View style={[s.exitBtn, { right: insets.right + 14, bottom: Math.max(insets.bottom, bottomOffset ?? 0) + 14 }]}>
    <IconButton label="Exit fullscreen" palette={palette} onPress={onPress}
      icon={color => <FullscreenIcon active color={color} />} />
  </View>;
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
  titleArea: { flex: 1, minWidth: 0 },
  title: { fontSize: 14, fontWeight: '800' },
  subtitle: { fontSize: 11, marginTop: 2 },
  toolbar: { width: '100%', maxWidth: 660, alignSelf: 'center', justifyContent: 'center', flexWrap: 'wrap' },
  exitBtn: {
    position: 'absolute',
    borderRadius: 999,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.22,
    shadowRadius: 6
  }
});
