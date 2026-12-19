import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import Action from './Action';
import DropdownField from './DropdownField';
import { CloseIcon } from './StudyArtwork';
import { Text } from './Typography';
import { formatSubjectShortName } from '../services/material-labels';
import type { AcademicYear, ThemeMode } from '../services/theme';
import { getTheme } from '../services/theme';
import type { PreferredMaterialType, UserPreferences } from '../services/preferences-model';

export interface CustomizeFeedSheetProps {
  visible: boolean;
  theme: ThemeMode;
  prefs: UserPreferences;
  branchOptions: ReadonlyArray<{ value: string; label: string }>;
  semesterOptions: ReadonlyArray<{ value: string; label: string }>;
  educatorOptions: ReadonlyArray<{ value: string; label: string }>;
  typeOptions: ReadonlyArray<{ value: string; label: string }>;
  availableElectives: ReadonlyArray<{
    code: string;
    name: string;
    semester: number;
    shortName?: string;
    aliases?: readonly string[];
  }>;
  electives: string[];
  onUpdatePref: <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => void;
  onToggleElective: (code: string) => void;
  onClearElectives: () => void;
  onClose: () => void;
}

const YEAR_OPTIONS: ReadonlyArray<{ value: AcademicYear; label: string }> = [
  { value: '1', label: '1st' },
  { value: '2', label: '2nd' },
  { value: '3', label: '3rd' },
  { value: '4', label: '4th' }
];

function validSemestersForYear(year: AcademicYear): number[] {
  const y = Number(year);
  return [y * 2 - 1, y * 2];
}

/**
 * Dedicated bottom sheet opened from Home's "Relevant for You → Customize" pill.
 * Contains ONLY study-feed preferences and enforces the same Year → Semester validity
 * reset as Edit Profile.
 */
export default function CustomizeFeedSheet({
  visible,
  theme,
  prefs,
  branchOptions,
  semesterOptions,
  educatorOptions,
  typeOptions,
  availableElectives,
  electives,
  onUpdatePref,
  onToggleElective,
  onClearElectives,
  onClose
}: CustomizeFeedSheetProps) {
  const palette = getTheme(theme);

  const handleYearChange = (nextYear: AcademicYear) => {
    void Haptics.selectionAsync().catch(() => {});
    onUpdatePref('year', nextYear);
    if (prefs.semester !== null && !validSemestersForYear(nextYear).includes(prefs.semester)) {
      onUpdatePref('semester', null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.backdropWrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close customize feed"
          onPress={onClose}
          style={[s.backdrop, { backgroundColor: palette.overlay }]}
        />
        <View
          accessibilityViewIsModal
          style={[s.sheet, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}
        >
          {/* Pinned Header with Done */}
          <View style={[s.header, { borderBottomColor: palette.lineSoft }]}>
            <View style={s.headerTextWrap}>
              <Text accessibilityRole="header" style={[s.title, { color: palette.text }]}>
                Customize Feed
              </Text>
              <Text style={[s.subtitle, { color: palette.muted }]}>
                Changes save automatically
              </Text>
            </View>
            <Action label="Done" shape="pill" theme={theme} onPress={onClose} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={6}
              onPress={onClose}
              style={({ pressed }) => [
                s.closeBtn,
                { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
                pressed && { opacity: 0.72 }
              ]}
            >
              <CloseIcon color={palette.text} size={14} />
            </Pressable>
          </View>

          {/* Scrollable Body */}
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.body}>
            <View style={s.section}>
              <Text style={[s.kicker, { color: palette.faint }]}>ACADEMIC YEAR</Text>
              <View style={s.yearRow}>
                {YEAR_OPTIONS.map(opt => {
                  const active = prefs.year === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => handleYearChange(opt.value)}
                      style={[
                        s.yearPill,
                        {
                          backgroundColor: active ? palette.ink : palette.cardAlt,
                          borderColor: active ? palette.ink : palette.lineSoft
                        }
                      ]}
                    >
                      <Text style={[s.yearPillText, { color: active ? palette.inkText : palette.text }]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <DropdownField
              label="Preferred Semester"
              value={prefs.semester === null ? '' : String(prefs.semester)}
              options={[...semesterOptions]}
              palette={palette}
              onSelect={val => onUpdatePref('semester', val ? Number(val) : null)}
            />

            <DropdownField
              label="Branch"
              value={prefs.branch}
              options={[...branchOptions]}
              palette={palette}
              onSelect={val => onUpdatePref('branch', val || 'CSE')}
            />

            <DropdownField
              label="Preferred Educator"
              value={prefs.preferredSource || ''}
              options={[...educatorOptions]}
              palette={palette}
              onSelect={val => onUpdatePref('preferredSource', val || '')}
            />

            <DropdownField
              label="Preferred Study Focus"
              value={prefs.preferredType || ''}
              options={[...typeOptions]}
              palette={palette}
              onSelect={val => onUpdatePref('preferredType', (val || 'all') as PreferredMaterialType)}
            />

            {availableElectives.length > 0 && (
              <View style={s.section}>
                <View style={s.electiveHeader}>
                  <Text style={[s.kicker, { color: palette.faint }]}>
                    ELECTIVE SUBJECTS {electives.length > 0 ? `(${electives.length})` : '(OPTIONAL)'}
                  </Text>
                  {electives.length > 0 && (
                    <Pressable
                      accessibilityRole="button"
                      hitSlop={6}
                      onPress={() => {
                        void Haptics.selectionAsync().catch(() => {});
                        onClearElectives();
                      }}
                    >
                      <Text style={[s.clearText, { color: palette.accentStrong }]}>Clear</Text>
                    </Pressable>
                  )}
                </View>
                <View style={s.electivesWrap}>
                  {availableElectives.map(subj => {
                    const code = subj.code.toUpperCase();
                    const active = electives.includes(code);
                    const shortLabel = formatSubjectShortName(subj, subj.semester) || subj.name;
                    return (
                      <Pressable
                        key={subj.code}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          void Haptics.selectionAsync().catch(() => {});
                          onToggleElective(code);
                        }}
                        style={[
                          s.electiveChip,
                          {
                            backgroundColor: active ? palette.ink : palette.panel,
                            borderColor: active ? palette.ink : palette.line
                          }
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[s.electiveCode, { color: active ? palette.inkText : palette.text }]}
                        >
                          {`${active ? '✓ ' : ''}${subj.code}${shortLabel && shortLabel !== subj.name ? ` · ${shortLabel}` : ''}`}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={[
                            s.electiveName,
                            { color: active ? 'rgba(255, 255, 255, 0.78)' : palette.muted }
                          ]}
                        >
                          {subj.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}
          </ScrollView>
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
    gap: 10,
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
  body: { padding: 18, gap: 14, paddingBottom: 28 },
  section: { gap: 8 },
  kicker: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8 },
  yearRow: { flexDirection: 'row', gap: 8 },
  yearPill: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  yearPillText: { fontSize: 13.5, fontWeight: '700' },
  electiveHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clearText: { fontSize: 12.5, fontWeight: '700' },
  electivesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  electiveChip: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
    maxWidth: '100%'
  },
  electiveCode: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  electiveName: { fontSize: 11, fontWeight: '500', marginTop: 1 }
});
