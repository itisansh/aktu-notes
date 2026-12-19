import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ChevronIcon, DownloadIcon, FilterSlidersIcon, SyllabusIcon } from './StudyArtwork';
import { Text } from './Typography';
import type { ThemePalette } from '../services/theme';

export interface FilterChipItem {
  key: string;
  label: string;
  active?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  showChevron?: boolean;
  destructive?: boolean;
}

export interface CompactFilterHeaderProps {
  /** Row 1 search bar (including its live universal dropdown directly underneath; never clipped). */
  searchSlot: React.ReactNode;
  /** Number of active non-default filters shown as badge on FilterSlidersIcon button. */
  activeFilterCount: number;
  /** Opens FilterBottomSheet. */
  onOpenFilters: () => void;
  /** Context-aware horizontal chip rail for Row 2. */
  chips: FilterChipItem[];
  /** Optional contextual Subject actions (Download all + Syllabus). */
  subjectActions?: {
    showDownloadAll: boolean;
    downloadLabel: string;
    downloadAccessibilityLabel: string;
    downloadDisabled: boolean;
    onDownloadAll: () => void;
    showSyllabus: boolean;
    syllabusAccessibilityLabel: string;
    syllabusDisabled: boolean;
    onOpenSyllabus: () => void;
  } | null;
  palette: ThemePalette;
}

/**
 * Unified 2-row Browse filter header:
 * - Row 1: Search bar + compact Filters icon button (badge when activeFilterCount > 0).
 *   The search slot wraps its own live dropdown above Row 2 via zIndex so it is never clipped.
 * - Row 2: Single horizontal chip rail.
 * - Optional compact contextual Subject action row (Download all + Syllabus).
 */
export default function CompactFilterHeader({
  searchSlot,
  activeFilterCount,
  onOpenFilters,
  chips,
  subjectActions,
  palette
}: CompactFilterHeaderProps) {
  return (
    <View style={s.root}>
      {/* Row 1: Search + Filter button (high zIndex so live search dropdown renders above Row 2) */}
      <View style={s.row1}>
        <View style={s.searchWrap}>{searchSlot}</View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            activeFilterCount > 0 ? `Open filters, ${activeFilterCount} active` : 'Open filters'
          }
          onPress={onOpenFilters}
          style={({ pressed }) => [
            s.filterBtn,
            {
              backgroundColor: activeFilterCount > 0 ? palette.ink : palette.card,
              borderColor: activeFilterCount > 0 ? palette.ink : palette.lineSoft
            },
            pressed && { opacity: 0.78, transform: [{ scale: 0.96 }] }
          ]}
        >
          <FilterSlidersIcon color={activeFilterCount > 0 ? palette.inkText : palette.text} size={17} />
          {activeFilterCount > 0 && (
            <View style={[s.badge, { backgroundColor: palette.mode === 'dark' ? '#B6401A' : palette.accent, borderColor: palette.panel }]}>
              <Text style={s.badgeText}>{activeFilterCount > 9 ? '9+' : activeFilterCount}</Text>
            </View>
          )}
        </Pressable>
      </View>

      {/* Row 2: Single horizontal chip rail */}
      {chips.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.chipRail}
          style={s.chipScroll}
        >
          {chips.map(chip => {
            const active = Boolean(chip.active);
            const destructive = Boolean(chip.destructive);
            return (
              <Pressable
                key={chip.key}
                accessibilityRole="button"
                accessibilityLabel={chip.accessibilityLabel || chip.label}
                accessibilityState={{ selected: active }}
                onPress={chip.onPress}
                style={({ pressed }) => [
                  s.chip,
                  {
                    backgroundColor: active
                      ? palette.ink
                      : destructive
                        ? palette.cardAlt
                        : palette.card,
                    borderColor: active
                      ? palette.ink
                      : destructive
                        ? palette.line
                        : palette.lineSoft
                  },
                  pressed && { opacity: 0.78 }
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    s.chipText,
                    {
                      color: active
                        ? palette.inkText
                        : destructive
                          ? palette.accentStrong
                          : palette.text
                    }
                  ]}
                >
                  {chip.label}
                </Text>
                {chip.showChevron && (
                  <ChevronIcon
                    direction="down"
                    color={active ? palette.inkText : palette.muted}
                    size={11}
                  />
                )}
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {/* Contextual Subject action row (preserves Download all + Syllabus) */}
      {subjectActions && (subjectActions.showDownloadAll || subjectActions.showSyllabus) && (
        <View style={s.subjectActionRow}>
          {subjectActions.showDownloadAll && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={subjectActions.downloadAccessibilityLabel}
              disabled={subjectActions.downloadDisabled}
              onPress={subjectActions.onDownloadAll}
              style={({ pressed }) => [
                s.subjectPill,
                {
                  backgroundColor: palette.card,
                  borderColor: palette.lineSoft,
                  opacity: subjectActions.downloadDisabled ? 0.55 : 1
                },
                pressed && !subjectActions.downloadDisabled && { opacity: 0.78 }
              ]}
            >
              <DownloadIcon color={palette.text} size={14} />
              <Text numberOfLines={1} style={[s.subjectPillText, { color: palette.text }]}>
                {subjectActions.downloadLabel}
              </Text>
            </Pressable>
          )}
          {subjectActions.showSyllabus && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={subjectActions.syllabusAccessibilityLabel}
              disabled={subjectActions.syllabusDisabled}
              onPress={subjectActions.onOpenSyllabus}
              style={({ pressed }) => [
                s.subjectPill,
                {
                  backgroundColor: palette.card,
                  borderColor: palette.lineSoft,
                  opacity: subjectActions.syllabusDisabled ? 0.55 : 1
                },
                pressed && !subjectActions.syllabusDisabled && { opacity: 0.78 }
              ]}
            >
              <SyllabusIcon color={palette.text} size={14} />
              <Text style={[s.subjectPillText, { color: palette.text }]}>Syllabus</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { gap: 10, zIndex: 40 },
  row1: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    zIndex: 50,
    overflow: 'visible'
  },
  searchWrap: { flex: 1, minWidth: 0, zIndex: 50, overflow: 'visible' },
  filterBtn: {
    width: 48,
    height: 48,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 0
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center'
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums']
  },
  chipScroll: { zIndex: 1 },
  chipRail: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingRight: 4 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7
  },
  chipText: { fontSize: 12.5, fontWeight: '700' },
  subjectActionRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, zIndex: 1 },
  subjectPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7
  },
  subjectPillText: { fontSize: 12.5, fontWeight: '700', fontVariant: ['tabular-nums'] }
});
