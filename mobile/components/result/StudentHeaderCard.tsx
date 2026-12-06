import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../Typography';
import { collectCarryOvers } from '../../services/result-calc';
import type { AktuResultPayload } from '../../services/result-calc';
import {
  deriveCurrentYear,
  formatCourseBranchLabel,
  formatInstituteLabel
} from '../../services/result-detail';
import { getTheme } from '../../services/theme';
import type { ThemeMode } from '../../services/theme';

function InfoRow({
  label,
  value,
  selectable = false,
  palette
}: {
  label: string;
  value: string;
  selectable?: boolean;
  palette: ReturnType<typeof getTheme>;
}) {
  return (
    <View style={[s.infoRow, { borderTopColor: palette.lineSoft }]}>
      <Text style={[s.infoLabel, { color: palette.faint }]}>{label}</Text>
      <Text selectable={selectable} style={[s.infoValue, { color: palette.text }]}>
        {value}
      </Text>
    </View>
  );
}

/**
 * Displays student identity metadata from an AKTU OneView result without inventing missing fields.
 */
export default function StudentHeaderCard({
  result,
  theme
}: {
  result: AktuResultPayload;
  theme: ThemeMode;
}) {
  const palette = getTheme(theme);
  const instituteLabel = formatInstituteLabel(result.institute);
  const courseBranchLabel = formatCourseBranchLabel(result.course);

  return (
    <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
      <Text style={[s.eyebrow, { color: palette.accentStrong }]}>STUDENT RECORD</Text>
      <Text selectable style={[s.studentName, { color: palette.text }]}>
        {result.name || `Roll No. ${result.rollNo}`}
      </Text>
      {result.hindiName ? (
        <Text style={[s.hindiName, { color: palette.muted }]}>{result.hindiName}</Text>
      ) : null}

      <View style={s.rows}>
        <InfoRow label="Roll Number" value={result.rollNo} selectable palette={palette} />
        {result.enrollmentNo ? (
          <InfoRow label="Enrollment No" value={result.enrollmentNo} selectable palette={palette} />
        ) : null}
        {instituteLabel ? <InfoRow label="Institute" value={instituteLabel} palette={palette} /> : null}
        {courseBranchLabel ? (
          <InfoRow label="Course & Branch" value={courseBranchLabel} palette={palette} />
        ) : null}
        {result.fatherName ? (
          <InfoRow label="Father's Name" value={result.fatherName} palette={palette} />
        ) : null}
        {result.gender ? <InfoRow label="Gender" value={result.gender} palette={palette} /> : null}
        {result.dob ? (
          <InfoRow label="DOB (as per AKTU record)" value={result.dob} selectable palette={palette} />
        ) : null}
      </View>
    </View>
  );
}

/**
 * Displays overall CGPA, earned credits, division, carry-overs, and derived current academic year.
 */
export function OverallSummaryCard({
  result,
  theme
}: {
  result: AktuResultPayload;
  theme: ThemeMode;
}) {
  const palette = getTheme(theme);
  const currentYear = deriveCurrentYear(result.years);
  const carryOverCount =
    result.overall.totalCarryOvers !== null
      ? result.overall.totalCarryOvers
      : collectCarryOvers(result.years).length;

  return (
    <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
      <Text style={[s.eyebrow, { color: palette.accentStrong }]}>OVERALL SUMMARY</Text>

      <View style={s.overallTop}>
        <View style={[s.cgpaBox, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
          <Text style={[s.cgpaLabel, { color: palette.faint }]}>CGPA</Text>
          <Text style={[s.cgpaValue, { color: palette.text }]}>
            {result.overall.cgpa !== null ? result.overall.cgpa.toFixed(2) : '—'}
          </Text>
        </View>

        <View style={s.metricsGrid}>
          <View style={[s.metricTile, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
            <Text style={[s.metricLabel, { color: palette.faint }]}>Credits Earned</Text>
            <Text style={[s.metricValue, { color: palette.text }]}>
              {result.overall.totalCreditsEarned !== null ? String(result.overall.totalCreditsEarned) : '—'}
            </Text>
          </View>
          <View style={[s.metricTile, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
            <Text style={[s.metricLabel, { color: palette.faint }]}>Current Year</Text>
            <Text style={[s.metricValue, { color: palette.text }]}>
              {currentYear !== null ? `Year ${currentYear}` : '—'}
            </Text>
          </View>
          <View style={[s.metricTile, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
            <Text style={[s.metricLabel, { color: palette.faint }]}>Division</Text>
            <Text numberOfLines={1} style={[s.metricValue, { color: palette.text }]}>
              {result.overall.division || '—'}
            </Text>
          </View>
          <View style={[s.metricTile, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
            <Text style={[s.metricLabel, { color: palette.faint }]}>Carry-Overs</Text>
            <Text
              style={[
                s.metricValue,
                { color: carryOverCount > 0 ? palette.danger : palette.greenInk }
              ]}
            >
              {String(carryOverCount)}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 22,
    padding: 18,
    gap: 10
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2
  },
  studentName: {
    fontSize: 21,
    fontWeight: '800',
    lineHeight: 27
  },
  hindiName: {
    fontSize: 14,
    fontWeight: '600',
    marginTop: -4
  },
  rows: {
    marginTop: 4
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    borderTopWidth: 1,
    paddingVertical: 9
  },
  infoLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    flexShrink: 0
  },
  infoValue: {
    fontSize: 13.5,
    fontWeight: '700',
    flex: 1,
    textAlign: 'right',
    lineHeight: 19
  },
  overallTop: {
    gap: 12
  },
  cgpaBox: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  cgpaLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.1
  },
  cgpaValue: {
    fontSize: 30,
    fontWeight: '800'
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  metricTile: {
    width: '48%',
    flexGrow: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 3
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '700'
  },
  metricValue: {
    fontSize: 15,
    fontWeight: '800'
  }
});
