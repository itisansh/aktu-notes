import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import Action from './Action';
import { CloseIcon } from './StudyArtwork';
import { Text, TextInput } from './Typography';
import { MATERIAL_SORT_OPTIONS } from '../services/material-sorting';
import type { MaterialDisplaySort } from '../services/material-sorting';
import type { AcademicYear, ThemeMode } from '../services/theme';
import { getTheme } from '../services/theme';

export type FilterDraftValues = {
  browseYear: AcademicYear | 'all';
  semester: number | null;
  selectedSource: string | null;
  category: string;
  noteStyle: 'all' | 'one-shot' | 'handwritten';
  sort: MaterialDisplaySort;
};

export interface FilterBottomSheetProps {
  visible: boolean;
  theme: ThemeMode;
  values: FilterDraftValues;
  showEducator: boolean;
  showCategory: boolean;
  showNoteStyle: boolean;
  showSort: boolean;
  educatorOptions: ReadonlyArray<{ value: string; label: string }>;
  onApply: (next: FilterDraftValues) => void;
  onResetToProfile: () => void;
  onClose: () => void;
}

const YEAR_PILLS: ReadonlyArray<{ value: AcademicYear | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: '1', label: '1st' },
  { value: '2', label: '2nd' },
  { value: '3', label: '3rd' },
  { value: '4', label: '4th' }
];

const CATEGORY_PILLS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '', label: 'All' },
  { value: 'notes', label: 'Notes' },
  { value: 'handwritten', label: 'Handwritten' },
  { value: 'pyq', label: 'AKTU PYQs' },
  { value: 'syllabus', label: 'Syllabus' }
];

const NOTE_STYLE_PILLS: ReadonlyArray<{ value: 'all' | 'one-shot' | 'handwritten'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'one-shot', label: 'One Shot' },
  { value: 'handwritten', label: 'Handwritten' }
];

function semestersForYear(year: AcademicYear | 'all'): number[] {
  if (year === '1') return [1, 2];
  if (year === '2') return [3, 4];
  if (year === '3') return [5, 6];
  if (year === '4') return [7, 8];
  return [1, 2, 3, 4, 5, 6, 7, 8];
}

/**
 * Bottom-anchored Browse Filter sheet using local draft state so API requests
 * only fire once when the user taps "Apply Filters".
 */
export default function FilterBottomSheet({
  visible,
  theme,
  values,
  showEducator,
  showCategory,
  showNoteStyle,
  showSort,
  educatorOptions,
  onApply,
  onResetToProfile,
  onClose
}: FilterBottomSheetProps) {
  const palette = getTheme(theme);
  const [draft, setDraft] = useState<FilterDraftValues>(values);
  const [educatorQuery, setEducatorQuery] = useState('');
  const wasVisibleRef = useRef(false);

  // Re-sync local draft state every time the sheet opens so quick-chip changes are never overwritten.
  useEffect(() => {
    if (visible && !wasVisibleRef.current) {
      setDraft(values);
      setEducatorQuery('');
    }
    wasVisibleRef.current = visible;
  }, [visible, values]);

  const semOptions = useMemo(() => semestersForYear(draft.browseYear), [draft.browseYear]);

  const filteredEducators = useMemo(() => {
    const q = educatorQuery.trim().toLowerCase();
    if (!q) return educatorOptions;
    return educatorOptions.filter(opt => opt.label.toLowerCase().includes(q));
  }, [educatorOptions, educatorQuery]);

  const selectYear = (nextYear: AcademicYear | 'all') => {
    void Haptics.selectionAsync().catch(() => {});
    const allowed = semestersForYear(nextYear);
    setDraft(prev => ({
      ...prev,
      browseYear: nextYear,
      semester: prev.semester !== null && allowed.includes(prev.semester) ? prev.semester : null
    }));
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.backdropWrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close filters"
          onPress={onClose}
          style={[s.backdrop, { backgroundColor: palette.overlay }]}
        />
        <View
          accessibilityViewIsModal
          style={[s.sheet, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}
        >
          {/* Pinned Header */}
          <View style={[s.header, { borderBottomColor: palette.lineSoft }]}>
            <View style={s.headerTextWrap}>
              <Text accessibilityRole="header" style={[s.title, { color: palette.text }]}>
                Filters &amp; Sort
              </Text>
              <Text style={[s.subtitle, { color: palette.muted }]}>
                Changes apply together when you tap Apply
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close filters"
              hitSlop={6}
              onPress={onClose}
              style={({ pressed }) => [
                s.closeBtn,
                { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
                pressed && { opacity: 0.72 }
              ]}
            >
              <CloseIcon color={palette.text} size={15} />
            </Pressable>
          </View>

          {/* Scrollable Body */}
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={s.body}
            keyboardShouldPersistTaps="handled"
          >
            {/* Year */}
            <View style={s.section}>
              <Text style={[s.kicker, { color: palette.faint }]}>ACADEMIC YEAR</Text>
              <View style={s.wrapRow}>
                {YEAR_PILLS.map(item => {
                  const active = draft.browseYear === item.value;
                  return (
                    <Pressable
                      key={item.value}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => selectYear(item.value)}
                      style={[
                        s.pill,
                        {
                          backgroundColor: active ? palette.ink : palette.cardAlt,
                          borderColor: active ? palette.ink : palette.lineSoft
                        }
                      ]}
                    >
                      <Text style={[s.pillText, { color: active ? palette.inkText : palette.text }]}>
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Semester */}
            <View style={s.section}>
              <Text style={[s.kicker, { color: palette.faint }]}>SEMESTER</Text>
              <View style={s.wrapRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: draft.semester === null }}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => {});
                    setDraft(prev => ({ ...prev, semester: null }));
                  }}
                  style={[
                    s.pill,
                    {
                      backgroundColor: draft.semester === null ? palette.ink : palette.cardAlt,
                      borderColor: draft.semester === null ? palette.ink : palette.lineSoft
                    }
                  ]}
                >
                  <Text style={[s.pillText, { color: draft.semester === null ? palette.inkText : palette.text }]}>
                    All
                  </Text>
                </Pressable>
                {semOptions.map(sem => {
                  const active = draft.semester === sem;
                  return (
                    <Pressable
                      key={sem}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => {
                        void Haptics.selectionAsync().catch(() => {});
                        setDraft(prev => ({ ...prev, semester: active ? null : sem }));
                      }}
                      style={[
                        s.pill,
                        {
                          backgroundColor: active ? palette.ink : palette.cardAlt,
                          borderColor: active ? palette.ink : palette.lineSoft
                        }
                      ]}
                    >
                      <Text style={[s.pillText, { color: active ? palette.inkText : palette.text }]}>
                        Sem {sem}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Category */}
            {showCategory && (
              <View style={s.section}>
                <Text style={[s.kicker, { color: palette.faint }]}>CATEGORY</Text>
                <View style={s.wrapRow}>
                  {CATEGORY_PILLS.map(item => {
                    const active = draft.category === item.value;
                    return (
                      <Pressable
                        key={item.label}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          void Haptics.selectionAsync().catch(() => {});
                          setDraft(prev => ({
                            ...prev,
                            category: item.value,
                            selectedSource:
                              item.value === 'pyq' || item.value === 'syllabus'
                                ? null
                                : prev.selectedSource
                          }));
                        }}
                        style={[
                          s.pill,
                          {
                            backgroundColor: active ? palette.ink : palette.cardAlt,
                            borderColor: active ? palette.ink : palette.lineSoft
                          }
                        ]}
                      >
                        <Text style={[s.pillText, { color: active ? palette.inkText : palette.text }]}>
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Note Style */}
            {showNoteStyle && (
              <View style={s.section}>
                <Text style={[s.kicker, { color: palette.faint }]}>NOTE STYLE</Text>
                <View style={s.wrapRow}>
                  {NOTE_STYLE_PILLS.map(item => {
                    const active = draft.noteStyle === item.value;
                    return (
                      <Pressable
                        key={item.value}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          void Haptics.selectionAsync().catch(() => {});
                          setDraft(prev => ({ ...prev, noteStyle: item.value }));
                        }}
                        style={[
                          s.pill,
                          {
                            backgroundColor: active ? palette.ink : palette.cardAlt,
                            borderColor: active ? palette.ink : palette.lineSoft
                          }
                        ]}
                      >
                        <Text style={[s.pillText, { color: active ? palette.inkText : palette.text }]}>
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Sort (client-side display sort for Materials view only) */}
            {showSort && (
              <View style={s.section}>
                <Text style={[s.kicker, { color: palette.faint }]}>SORT MATERIALS</Text>
                <View style={s.wrapRow}>
                  {MATERIAL_SORT_OPTIONS.map(item => {
                    const active = draft.sort === item.value;
                    return (
                      <Pressable
                        key={item.value}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          void Haptics.selectionAsync().catch(() => {});
                          setDraft(prev => ({ ...prev, sort: item.value }));
                        }}
                        style={[
                          s.pill,
                          {
                            backgroundColor: active ? palette.ink : palette.cardAlt,
                            borderColor: active ? palette.ink : palette.lineSoft
                          }
                        ]}
                      >
                        <Text style={[s.pillText, { color: active ? palette.inkText : palette.text }]}>
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Educator */}
            {showEducator && draft.category !== 'pyq' && draft.category !== 'syllabus' && educatorOptions.length > 0 && (
              <View style={s.section}>
                <Text style={[s.kicker, { color: palette.faint }]}>EDUCATOR</Text>
                {educatorOptions.length > 6 && (
                  <TextInput
                    value={educatorQuery}
                    onChangeText={setEducatorQuery}
                    placeholder="Filter educators…"
                    placeholderTextColor={palette.faint}
                    style={[
                      s.searchInput,
                      {
                        backgroundColor: palette.panel,
                        borderColor: palette.line,
                        color: palette.text
                      }
                    ]}
                  />
                )}
                <View style={s.educatorList}>
                  {filteredEducators.map(opt => {
                    const val = opt.value || null;
                    const active = (draft.selectedSource || null) === val;
                    return (
                      <Pressable
                        key={opt.value || '__all__'}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          void Haptics.selectionAsync().catch(() => {});
                          setDraft(prev => ({ ...prev, selectedSource: val }));
                        }}
                        style={[
                          s.educatorRow,
                          {
                            backgroundColor: active ? palette.bannerBg : palette.cardAlt,
                            borderColor: active ? palette.bannerBorder : palette.lineSoft
                          }
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            s.educatorText,
                            { color: active ? palette.bannerText : palette.text }
                          ]}
                        >
                          {opt.label}
                        </Text>
                        {active && (
                          <Text style={[s.check, { color: palette.accentStrong }]}>✓</Text>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}
          </ScrollView>

          {/* Pinned Footer */}
          <View style={[s.footer, { borderTopColor: palette.lineSoft, backgroundColor: palette.card }]}>
            <View style={{ flex: 1 }}>
              <Action
                label="Reset to Profile"
                secondary
                shape="pill"
                theme={theme}
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => {});
                  onResetToProfile();
                  onClose();
                }}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Action
                label="Apply Filters"
                shape="pill"
                theme={theme}
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => {});
                  onApply(draft);
                  onClose();
                }}
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdropWrap: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject },
  sheet: {
    maxHeight: '85%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderBottomWidth: 0,
    overflow: 'hidden'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  headerTextWrap: { flex: 1, minWidth: 0 },
  title: { fontSize: 17, fontWeight: '800' },
  subtitle: { fontSize: 12, marginTop: 2 },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  body: { padding: 18, gap: 18 },
  section: { gap: 8 },
  kicker: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  pill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7
  },
  pillText: { fontSize: 12.5, fontWeight: '700', fontVariant: ['tabular-nums'] },
  searchInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13.5
  },
  educatorList: { gap: 6 },
  educatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9
  },
  educatorText: { flex: 1, fontSize: 13, fontWeight: '600' },
  check: { fontSize: 13, fontWeight: '800' },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 18,
    borderTopWidth: StyleSheet.hairlineWidth
  }
});
