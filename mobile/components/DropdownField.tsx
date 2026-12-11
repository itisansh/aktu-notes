import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './Typography';
import type { ThemePalette } from '../services/theme';

export type DropdownOption = {
  value: string;
  label: string;
  subtitle?: string;
};

export default function DropdownField({
  label,
  value,
  options,
  onSelect,
  palette,
  disabled = false,
  compact = false
}: {
  label: string;
  value: string;
  options: DropdownOption[];
  onSelect: (value: string) => void;
  palette: ThemePalette;
  disabled?: boolean;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((opt) => opt.value === value) || options[0];

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selected?.label || 'Select'}`}
        accessibilityState={{ expanded: open, disabled }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          compact ? s.compactTrigger : s.fullTrigger,
          {
            backgroundColor: compact ? palette.card : palette.panel,
            borderColor: palette.line
          },
          disabled && { opacity: 0.48 },
          pressed && !disabled && { opacity: 0.8 }
        ]}
      >
        <View style={s.triggerTextWrap}>
          <Text numberOfLines={1} style={[compact ? s.compactLabel : s.fullLabel, { color: palette.faint }]}>
            {label}
          </Text>
          <Text numberOfLines={1} style={[compact ? s.compactValue : s.fullValue, { color: palette.text }]}>
            {selected?.label || 'Select'}
          </Text>
        </View>
        <Text style={[s.chevron, { color: palette.muted }]}>▾</Text>
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <View style={s.backdropWrap}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Close ${label} menu`}
            onPress={() => setOpen(false)}
            style={[s.backdrop, { backgroundColor: palette.overlay }]}
          />
          <View style={[s.sheet, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <View style={[s.sheetHeader, { borderBottomColor: palette.lineSoft }]}>
              <Text style={[s.sheetTitle, { color: palette.text }]}>{label}</Text>
              <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={s.closeBtn}>
                <Text style={[s.closeText, { color: palette.accentStrong }]}>Done</Text>
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={s.optionList} bounces={false}>
              {options.map((opt) => {
                const active = opt.value === value;
                return (
                  <Pressable
                    key={opt.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      onSelect(opt.value);
                      setOpen(false);
                    }}
                    style={({ pressed }) => [
                      s.optionRow,
                      { borderBottomColor: palette.lineSoft },
                      active && { backgroundColor: palette.mode === 'dark' ? palette.cardAlt : palette.bannerBg },
                      pressed && { opacity: 0.78 }
                    ]}
                  >
                    <View style={s.optionTextWrap}>
                      <Text
                        style={[
                          s.optionLabel,
                          { color: active ? (palette.mode === 'dark' ? palette.text : palette.accentStrong) : palette.text }
                        ]}
                      >
                        {opt.label}
                      </Text>
                      {!!opt.subtitle && (
                        <Text style={[s.optionSub, { color: palette.muted }]}>{opt.subtitle}</Text>
                      )}
                    </View>
                    {active && <Text style={[s.check, { color: palette.mode === 'dark' ? palette.text : palette.accentStrong }]}>✓</Text>}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  compactTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    minWidth: 132,
    flexGrow: 1,
    flexBasis: 140
  },
  fullTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11
  },
  triggerTextWrap: { flex: 1, minWidth: 0, gap: 2 },
  compactLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase' },
  fullLabel: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase' },
  compactValue: { fontSize: 13, fontWeight: '700' },
  fullValue: { fontSize: 14.5, fontWeight: '700' },
  chevron: { fontSize: 13, fontWeight: '800' },
  backdropWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 22
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject
  },
  sheet: {
    borderWidth: 1,
    borderRadius: 22,
    overflow: 'hidden',
    maxHeight: '70%'
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1
  },
  sheetTitle: { fontSize: 16, fontWeight: '800' },
  closeBtn: { paddingHorizontal: 6, paddingVertical: 4 },
  closeText: { fontSize: 14, fontWeight: '700' },
  optionList: { maxHeight: 340 },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1
  },
  optionTextWrap: { flex: 1, minWidth: 0, gap: 2 },
  optionLabel: { fontSize: 14.5, fontWeight: '700' },
  optionSub: { fontSize: 12, fontWeight: '500' },
  check: { fontSize: 16, fontWeight: '800' }
});
