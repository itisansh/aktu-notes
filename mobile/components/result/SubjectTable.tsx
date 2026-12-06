import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../Typography';
import type { AktuResultSubject } from '../../services/result-calc';
import { hasNullSubjectMarks } from '../../services/result-detail';
import { getTheme } from '../../services/theme';
import type { ThemeMode } from '../../services/theme';

function formatMark(value: number | null): string {
  return value === null ? '—' : String(value);
}

/**
 * Renders the expandable per-year subject table with back-paper highlights and explicit missing-marks notices.
 */
export default function SubjectTable({
  subjects,
  theme
}: {
  subjects: AktuResultSubject[];
  theme: ThemeMode;
}) {
  const palette = getTheme(theme);
  const isDark = theme === 'dark';

  if (!subjects || subjects.length === 0) {
    return (
      <View style={[s.emptyWrap, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
        <Text style={[s.emptyText, { color: palette.muted }]}>No subject breakdown available for this year.</Text>
      </View>
    );
  }

  const missingMarks = hasNullSubjectMarks(subjects);
  const backRowBg = isDark ? 'rgba(248, 113, 113, 0.16)' : 'rgba(185, 28, 28, 0.08)';
  const backBadgeBg = isDark ? 'rgba(248, 113, 113, 0.24)' : 'rgba(185, 28, 28, 0.14)';

  return (
    <View style={s.wrap}>
      {missingMarks ? (
        <View style={[s.noticeBox, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
          <Text style={[s.noticeText, { color: palette.bannerText }]}>
            Marks not shown by AKTU (grades only).
          </Text>
        </View>
      ) : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={[s.table, { borderColor: palette.lineSoft }]}>
          <View style={[s.row, s.headerRow, { backgroundColor: palette.cardAlt, borderBottomColor: palette.lineSoft }]}>
            <Text style={[s.cell, s.colCode, s.headText, { color: palette.faint }]}>Code</Text>
            <Text style={[s.cell, s.colName, s.headText, { color: palette.faint }]}>Subject</Text>
            <Text style={[s.cell, s.colType, s.headText, { color: palette.faint }]}>Type</Text>
            <Text style={[s.cell, s.colNum, s.headText, { color: palette.faint }]}>Int</Text>
            <Text style={[s.cell, s.colNum, s.headText, { color: palette.faint }]}>Ext</Text>
            <Text style={[s.cell, s.colNum, s.headText, { color: palette.faint }]}>Tot</Text>
            <Text style={[s.cell, s.colGrade, s.headText, { color: palette.faint }]}>Grade</Text>
          </View>

          {subjects.map((subject, idx) => {
            const gradeText = subject.grade?.trim().toUpperCase() || '—';
            const isBack = subject.backPaper || gradeText === 'F';
            return (
              <View
                key={`${subject.code || 'sub'}-${idx}`}
                style={[
                  s.row,
                  {
                    borderBottomColor: palette.lineSoft,
                    backgroundColor: isBack ? backRowBg : palette.panel
                  },
                  idx === subjects.length - 1 && s.lastRow
                ]}
              >
                <Text style={[s.cell, s.colCode, s.codeText, { color: isBack ? palette.danger : palette.text }]}>
                  {subject.code || '—'}
                </Text>

                <View style={[s.cell, s.colName, s.nameCell]}>
                  <Text style={[s.nameText, { color: palette.text }]}>{subject.name || '—'}</Text>
                  {isBack ? (
                    <View style={[s.backBadge, { backgroundColor: backBadgeBg, borderColor: palette.danger }]}>
                      <Text style={[s.backBadgeText, { color: palette.danger }]}>Back Paper</Text>
                    </View>
                  ) : null}
                </View>

                <Text style={[s.cell, s.colType, s.mutedCell, { color: palette.muted }]}>
                  {subject.type || '—'}
                </Text>
                <Text style={[s.cell, s.colNum, s.numCell, { color: palette.text }]}>
                  {formatMark(subject.internal)}
                </Text>
                <Text style={[s.cell, s.colNum, s.numCell, { color: palette.text }]}>
                  {formatMark(subject.external)}
                </Text>
                <Text style={[s.cell, s.colNum, s.numCell, { color: palette.text }]}>
                  {formatMark(subject.total)}
                </Text>
                <Text
                  style={[
                    s.cell,
                    s.colGrade,
                    s.gradeCell,
                    { color: isBack ? palette.danger : palette.text }
                  ]}
                >
                  {gradeText}
                </Text>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    gap: 10,
    marginTop: 6
  },
  emptyWrap: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 6
  },
  emptyText: {
    fontSize: 13,
    fontWeight: '600'
  },
  noticeBox: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  noticeText: {
    fontSize: 12.5,
    fontWeight: '700'
  },
  table: {
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden'
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 10
  },
  headerRow: {
    paddingVertical: 8
  },
  lastRow: {
    borderBottomWidth: 0
  },
  cell: {
    paddingRight: 8
  },
  colCode: {
    width: 82
  },
  colName: {
    width: 196
  },
  colType: {
    width: 78
  },
  colNum: {
    width: 44,
    textAlign: 'right'
  },
  colGrade: {
    width: 54,
    textAlign: 'right',
    paddingRight: 0
  },
  headText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4
  },
  codeText: {
    fontSize: 12,
    fontWeight: '800'
  },
  nameCell: {
    gap: 4,
    alignItems: 'flex-start'
  },
  nameText: {
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 17
  },
  backBadge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2
  },
  backBadgeText: {
    fontSize: 10.5,
    fontWeight: '800'
  },
  mutedCell: {
    fontSize: 12,
    fontWeight: '600'
  },
  numCell: {
    fontSize: 12.5,
    fontWeight: '700'
  },
  gradeCell: {
    fontSize: 13,
    fontWeight: '800'
  }
});
