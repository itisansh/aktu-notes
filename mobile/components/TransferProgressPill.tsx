import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import LoadingIndicator from './LoadingIndicator';
import { Text } from './Typography';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';
import { transferProgress } from '../services/transfer-progress';
import type { ActiveTransferSnapshot } from '../services/transfer-progress';

export interface TransferProgressPillProps {
  theme: ThemeMode;
  bottomOffset: number;
}

export default function TransferProgressPill({ theme, bottomOffset }: TransferProgressPillProps) {
  const [snapshot, setSnapshot] = useState<ActiveTransferSnapshot | null>(() =>
    transferProgress.getSnapshot()
  );

  useEffect(() => {
    setSnapshot(transferProgress.getSnapshot());
    return transferProgress.subscribe(setSnapshot);
  }, []);

  if (!snapshot) return null;

  const palette = getTheme(theme);
  const pct = Math.min(100, Math.max(0, Math.round(snapshot.fraction * 100)));
  const title = snapshot.batchTotal
    ? `${snapshot.label} (${snapshot.batchCurrent ?? 0}/${snapshot.batchTotal})`
    : snapshot.label;

  return (
    <View pointerEvents="box-none" style={[s.anchor, { bottom: bottomOffset }]}>
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={title}
        accessibilityValue={{ min: 0, max: 100, now: pct }}
        style={[
          s.pill,
          {
            backgroundColor: palette.card,
            borderColor: palette.line
          }
        ]}
      >
        <LoadingIndicator color={palette.accent} size={16} accessibilityLabel="Transfer in progress" />

        <View style={s.middle}>
          <Text numberOfLines={1} style={[s.label, { color: palette.text }]}>
            {title}
          </Text>
          <View style={[s.track, { backgroundColor: palette.lineSoft }]}>
            <View style={[s.fill, { width: `${pct}%`, backgroundColor: palette.accent }]} />
          </View>
        </View>

        <View style={s.right}>
          <Text style={[s.pct, { color: palette.text }]}>{pct}%</Text>
          {snapshot.cancellable && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Cancel ${snapshot.label}`}
              hitSlop={8}
              onPress={() => transferProgress.cancel()}
              style={({ pressed }) => [
                s.cancelBtn,
                { borderColor: palette.line, backgroundColor: palette.cardAlt },
                pressed && { opacity: 0.7 }
              ]}
            >
              <Text style={[s.cancelText, { color: palette.muted }]}>Cancel</Text>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  anchor: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 40
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1,
    shadowColor: '#0F1115',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4
  },
  middle: {
    flex: 1,
    gap: 6,
    minWidth: 0
  },
  label: {
    fontSize: 12.5,
    fontWeight: '700'
  },
  track: {
    height: 3,
    borderRadius: 999,
    overflow: 'hidden'
  },
  fill: {
    height: 3,
    borderRadius: 999
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  pct: {
    fontSize: 12,
    fontWeight: '800',
    minWidth: 32,
    textAlign: 'right',
    fontVariant: ['tabular-nums']
  },
  cancelBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1
  },
  cancelText: {
    fontSize: 11.5,
    fontWeight: '700'
  }
});
