import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../Typography';
import SubjectTable from './SubjectTable';
import { ygpaForYear } from '../../services/result-calc';
import type { AktuResultYear } from '../../services/result-calc';
import { resultStatusTone } from '../../services/result-detail';
import { getTheme } from '../../services/theme';
import type { ThemeMode } from '../../services/theme';

/**
 * Displays an academic year's summary and expands on tap to reveal its SubjectTable.
 */
export default function YearCard({
  year,
  theme,
  defaultExpanded = false
}: {
  year: AktuResultYear;
  theme: ThemeMode;
  defaultExpanded?: boolean;
}) {
  const palette = getTheme(theme);
  const isDark = theme === 'dark';
  const [expanded, setExpanded] = useState(defaultExpanded);

  const ygpa = ygpaForYear(year);
  const tone = resultStatusTone(year.result);
  const badgeColors =
    tone === 'pass'
      ? {
          bg: isDark ? 'rgba(22, 163, 74, 0.2)' : 'rgba(22, 163, 74, 0.12)',
          fg: palette.greenInk
        }
      : tone === 'warning'
        ? {
            bg: palette.bannerBg,
            fg: palette.bannerText
          }
        : tone === 'danger'
          ? {
              bg: isDark ? 'rgba(248, 113, 113, 0.2)' : 'rgba(185, 28, 28, 0.12)',
              fg: palette.danger
            }
          : {
              bg: palette.cardAlt,
              fg: palette.text
            };

  const hasMarks = year.marksObtained !== null && year.marksTotal !== null;

  return (
    <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((prev) => !prev)}
        style={({ pressed }) => [s.headerBtn, pressed && { opacity: 0.8 }]}
      >
        <View style={s.topRow}>
          <View style={s.titleGroup}>
            <Text style={[s.yearTitle, { color: palette.text }]}>Year {year.year}</Text>
            {year.semesters.length > 0 ? (
              <View style={[s.semPill, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
                <Text style={[s.semPillText, { color: palette.muted }]}>
                  Sem {year.semesters.join(', ')}
                </Text>
              </View>
            ) : null}
          </View>

          {year.result ? (
            <View style={[s.statusBadge, { backgroundColor: badgeColors.bg }]}>
              <Text style={[s.statusText, { color: badgeColors.fg }]}>{year.result}</Text>
            </View>
          ) : null}
        </View>

        {year.session ? (
          <Text style={[s.sessionText, { color: palette.muted }]}>{year.session}</Text>
        ) : null}

        <View style={s.metricsRow}>
          <View style={[s.metricChip, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
            <Text style={[s.metricLabel, { color: palette.faint }]}>SGPA</Text>
            <Text style={[s.metricVal, { color: palette.text }]}>
              {year.sgpa !== null ? year.sgpa.toFixed(2) : '—'}
            </Text>
          </View>

          <View style={[s.metricChip, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
            <Text style={[s.metricLabel, { color: palette.faint }]}>YGPA</Text>
            <Text style={[s.metricVal, { color: palette.text }]}>
              {ygpa !== null ? ygpa.toFixed(2) : '—'}
            </Text>
          </View>

          {hasMarks ? (
            <View style={[s.metricChip, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
              <Text style={[s.metricLabel, { color: palette.faint }]}>Marks</Text>
              <Text style={[s.metricVal, { color: palette.text }]}>
                {year.marksObtained}/{year.marksTotal}
              </Text>
            </View>
          ) : null}
        </View>

        {year.carryOver.length > 0 ? (
          <View style={s.metaRow}>
            <Text style={[s.metaLabel, { color: palette.danger }]}>Carry-over:</Text>
            <Text style={[s.metaVal, { color: palette.danger }]}>{year.carryOver.join(', ')}</Text>
          </View>
        ) : null}

        {year.audit || year.dateOfDeclaration ? (
          <View style={s.metaRow}>
            <Text style={[s.metaMuted, { color: palette.muted }]}>
              {[
                year.audit ? `Audit: ${year.audit}` : null,
                year.dateOfDeclaration ? `Declared: ${year.dateOfDeclaration}` : null
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
        ) : null}

        <View style={s.expandRow}>
          <Text style={[s.expandText, { color: palette.accentStrong }]}>
            {expanded
              ? `Hide subjects (${year.subjects.length}) ▲`
              : `Tap to view subjects (${year.subjects.length}) ▼`}
          </Text>
        </View>
      </Pressable>

      {expanded ? <SubjectTable subjects={year.subjects} theme={theme} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 22,
    padding: 18,
    gap: 8
  },
  headerBtn: {
    gap: 10
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    flex: 1
  },
  yearTitle: {
    fontSize: 18,
    fontWeight: '800'
  },
  semPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3
  },
  semPillText: {
    fontSize: 12,
    fontWeight: '700'
  },
  statusBadge: {
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 4
  },
  statusText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4
  },
  sessionText: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: -4
  },
  metricsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  metricChip: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 88,
    flexGrow: 1,
    gap: 2
  },
  metricLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6
  },
  metricVal: {
    fontSize: 15,
    fontWeight: '800'
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },
  metaLabel: {
    fontSize: 12.5,
    fontWeight: '800'
  },
  metaVal: {
    fontSize: 12.5,
    fontWeight: '700',
    flex: 1
  },
  metaMuted: {
    fontSize: 12.5,
    fontWeight: '600'
  },
  expandRow: {
    paddingTop: 2
  },
  expandText: {
    fontSize: 12.5,
    fontWeight: '800'
  }
});
