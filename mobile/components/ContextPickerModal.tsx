import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { CloseIcon } from './StudyArtwork';
import { Text } from './Typography';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';

export interface ContextPickerOption<T extends string> {
  value: T;
  label: string;
  subtitle?: string;
}

export interface ContextPickerModalProps<T extends string> {
  visible: boolean;
  title: string;
  subtitle?: string;
  options: ContextPickerOption<T>[];
  selected: T;
  theme: ThemeMode;
  onSelect: (value: T) => void;
  onClose: () => void;
}

export default function ContextPickerModal<T extends string>({
  visible,
  title,
  subtitle,
  options,
  selected,
  theme,
  onSelect,
  onClose
}: ContextPickerModalProps<T>) {
  const palette = getTheme(theme);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={s.backdropWrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Close ${title} picker`}
          onPress={onClose}
          style={[s.backdrop, { backgroundColor: palette.overlay }]}
        />
        <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
          <View style={[s.header, { borderBottomColor: palette.lineSoft }]}>
            <View style={s.headerTextWrap}>
              <Text numberOfLines={1} style={[s.title, { color: palette.text }]}>
                {title}
              </Text>
              {!!subtitle && (
                <Text numberOfLines={2} style={[s.subtitle, { color: palette.muted }]}>
                  {subtitle}
                </Text>
              )}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Close ${title}`}
              hitSlop={8}
              onPress={onClose}
              style={({ pressed }) => [
                s.closeBtn,
                { backgroundColor: palette.cardAlt },
                pressed && { opacity: 0.72 }
              ]}
            >
              <CloseIcon color={palette.muted} size={16} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            bounces={false}
            contentContainerStyle={s.optionList}
          >
            {options.map((opt) => {
              const active = opt.value === selected;
              return (
                <Pressable
                  key={opt.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => {});
                    onSelect(opt.value);
                    onClose();
                  }}
                  style={({ pressed }) => [
                    s.optionRow,
                    active
                      ? {
                          backgroundColor: palette.bannerBg,
                          borderColor: palette.bannerBorder
                        }
                      : {
                          backgroundColor: 'transparent',
                          borderColor: 'transparent'
                        },
                    pressed && { opacity: 0.78 }
                  ]}
                >
                  <View style={s.optionTextWrap}>
                    <Text
                      numberOfLines={1}
                      style={[
                        s.optionLabel,
                        { color: active ? palette.bannerText : palette.text }
                      ]}
                    >
                      {opt.label}
                    </Text>
                    {!!opt.subtitle && (
                      <Text
                        numberOfLines={2}
                        style={[
                          s.optionSub,
                          { color: active ? palette.muted : palette.faint }
                        ]}
                      >
                        {opt.subtitle}
                      </Text>
                    )}
                  </View>
                  {active && (
                    <Text
                      accessibilityElementsHidden
                      importantForAccessibility="no"
                      style={[s.checkmark, { color: palette.accentStrong }]}
                    >
                      ✓
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdropWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 22
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject
  },
  card: {
    borderWidth: 1,
    borderRadius: 22,
    overflow: 'hidden',
    maxHeight: '72%'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 15,
    borderBottomWidth: 1
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  title: {
    fontSize: 16.5,
    fontWeight: '800',
    letterSpacing: -0.2
  },
  subtitle: {
    fontSize: 12.5,
    fontWeight: '500',
    lineHeight: 17
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center'
  },
  optionList: {
    padding: 10,
    gap: 6
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1
  },
  optionTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  optionLabel: {
    fontSize: 14.5,
    fontWeight: '700'
  },
  optionSub: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16
  },
  checkmark: {
    fontSize: 16,
    fontWeight: '800'
  }
});
