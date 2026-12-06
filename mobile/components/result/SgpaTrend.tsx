import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../Typography';
import {
  collectCarryOvers,
  creditsSummary,
  GRADE_ORDER,
  gradeDistribution,
  requiredSgpaForTarget,
  sgpaTrend,
  ygpaForYear
} from '../../services/result-calc';
import type { AktuResultPayload } from '../../services/result-calc';
import { formatTargetCgpaMessage } from '../../services/result-detail';
import { getTheme } from '../../services/theme';
import type { ThemeMode } from '../../services/theme';

/**
 * Renders AKTU Notes insights derived solely from the normalized result payload.
 */
export default function SgpaTrend({
  result,
  theme
}: {
  result: AktuResultPayload;
  theme: ThemeMode;
}) {
  const palette = getTheme(theme);
  const isDark = theme === 'dark';

  const trend = sgpaTrend(result.years);
  const grades = gradeDistribution(result.years);
  const credits = creditsSummary(result.years);
  const carryOvers = collectCarryOvers(result.years);
  const hasSpread = Boolean(trend.best && trend.worst && trend.best.sgpa > trend.worst.sgpa);

  const creditsBasis =
    result.overall.totalCreditsEarned !== null && result.overall.totalCreditsEarned > 0
      ? result.overall.totalCreditsEarned
      : credits.earned > 0
        ? credits.earned
        : null;

  const target75 = requiredSgpaForTarget(result.overall.cgpa, creditsBasis, 7.5);
  const target80 = requiredSgpaForTarget(result.overall.cgpa, creditsBasis, 8.0);

  const ygpaEntries = result.years
    .map((year) => ({ year: year.year, ygpa: ygpaForYear(year) }))
    .filter((entry): entry is { year: number; ygpa: number } => entry.ygpa !== null);

  return (
    <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
      <Text style={[s.eyebrow, { color: palette.accentStrong }]}>INSIGHTS</Text>
      <Text style={[s.title, { color: palette.text }]}>Calculated by AKTU Notes</Text>

      <View style={s.section}>
        <Text style={[s.sectionTitle, { color: palette.muted }]}>YGPA per year</Text>
        {ygpaEntries.length > 0 ? (
          <View style={s.chipRow}>
            {ygpaEntries.map((entry) => (
              <View
                key={entry.year}
                style={[s.chip, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}
              >
                <Text style={[s.chipLabel, { color: palette.faint }]}>Year {entry.year}</Text>
                <Text style={[s.chipValue, { color: palette.text }]}>{entry.ygpa.toFixed(2)}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={[s.emptyText, { color: palette.faint }]}>No year GPA data available yet.</Text>
        )}
      </View>

      <View style={s.section}>
        <Text style={[s.sectionTitle, { color: palette.muted }]}>SGPA trend</Text>
        {trend.points.length > 0 ? (
          <View style={s.trendWrap}>
            <View style={s.barRow}>
              {trend.points.map((point, index) => {
                const isBest = hasSpread && trend.best === point;
                const isWorst = hasSpread && trend.worst === point;
                const fillColor = isBest
                  ? palette.green
                  : isWorst
                    ? palette.danger
                    : palette.accent;
                const heightPct = Math.max(12, Math.min(100, (point.sgpa / 10) * 100));

                return (
                  <View key={`${point.year}-${point.label}-${index}`} style={s.barCol}>
                    <Text style={[s.barScore, { color: palette.text }]}>{point.sgpa.toFixed(2)}</Text>
                    <View style={[s.barTrack, { backgroundColor: palette.cardAlt }]}>
                      <View style={[s.barFill, { height: `${heightPct}%`, backgroundColor: fillColor }]} />
                    </View>
                    <Text numberOfLines={1} style={[s.barLabel, { color: palette.faint }]}>
                      {point.label}
                    </Text>
                  </View>
                );
              })}
            </View>

            {hasSpread && trend.best && trend.worst ? (
              <View style={s.bestWorstRow}>
                <View style={[s.highlightPill, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
                  <Text style={[s.highlightLabel, { color: palette.greenInk }]}>
                    Best: {trend.best.label} ({trend.best.sgpa.toFixed(2)})
                  </Text>
                </View>
                <View style={[s.highlightPill, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
                  <Text style={[s.highlightLabel, { color: palette.danger }]}>
                    Lowest: {trend.worst.label} ({trend.worst.sgpa.toFixed(2)})
                  </Text>
                </View>
              </View>
            ) : trend.points.length > 1 && trend.best ? (
              <View style={s.bestWorstRow}>
                <View style={[s.highlightPill, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
                  <Text style={[s.highlightLabel, { color: palette.muted }]}>
                    Consistent SGPA across years ({trend.best.sgpa.toFixed(2)})
                  </Text>
                </View>
              </View>
            ) : null}
          </View>
        ) : (
          <Text style={[s.emptyText, { color: palette.faint }]}>Not enough SGPA points to plot a trend.</Text>
        )}
      </View>

      <View style={s.section}>
        <Text style={[s.sectionTitle, { color: palette.muted }]}>Grade distribution</Text>
        <View style={s.chipRow}>
          {GRADE_ORDER.map((grade) => {
            const count = grades[grade];
            const isF = grade === 'F' && count > 0;
            return (
              <View
                key={grade}
                style={[
                  s.gradePill,
                  {
                    backgroundColor: isF
                      ? isDark
                        ? 'rgba(248, 113, 113, 0.2)'
                        : 'rgba(185, 28, 28, 0.1)'
                      : palette.panel,
                    borderColor: isF ? palette.danger : palette.lineSoft
                  }
                ]}
              >
                <Text style={[s.gradeKey, { color: isF ? palette.danger : palette.faint }]}>{grade}</Text>
                <Text style={[s.gradeCount, { color: isF ? palette.danger : palette.text }]}>{count}</Text>
              </View>
            );
          })}
        </View>
      </View>

      <View style={s.section}>
        <Text style={[s.sectionTitle, { color: palette.muted }]}>Credits earned vs attempted</Text>
        <View style={[s.infoBox, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
          <Text style={[s.infoBoxText, { color: palette.text }]}>
            {credits.attempted > 0
              ? `${credits.earned} earned / ${credits.attempted} attempted`
              : result.overall.totalCreditsEarned !== null
                ? `${result.overall.totalCreditsEarned} earned (subject credits unavailable)`
                : 'Credit breakdown unavailable'}
          </Text>
        </View>
      </View>

      <View style={s.section}>
        <Text style={[s.sectionTitle, { color: palette.muted }]}>Target CGPA planner</Text>
        <View style={s.plannerStack}>
          {[target75, target80].map((estimate) => (
            <View
              key={estimate.targetCgpa}
              style={[s.infoBox, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}
            >
              <Text style={[s.plannerTarget, { color: palette.accentStrong }]}>
                Target {estimate.targetCgpa.toFixed(1)}
              </Text>
              <Text style={[s.infoBoxText, { color: palette.text }]}>
                {formatTargetCgpaMessage(estimate)}
              </Text>
            </View>
          ))}
        </View>
      </View>

      <View style={s.section}>
        <Text style={[s.sectionTitle, { color: palette.muted }]}>All carry-overs across years</Text>
        {carryOvers.length > 0 ? (
          <View style={s.chipRow}>
            {carryOvers.map((code) => (
              <View
                key={code}
                style={[
                  s.carryChip,
                  {
                    backgroundColor: isDark ? 'rgba(248, 113, 113, 0.2)' : 'rgba(185, 28, 28, 0.1)',
                    borderColor: palette.danger
                  }
                ]}
              >
                <Text style={[s.carryText, { color: palette.danger }]}>{code}</Text>
              </View>
            ))}
          </View>
        ) : (
          <View style={[s.infoBox, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
            <Text style={[s.infoBoxText, { color: palette.greenInk }]}>No carry-over papers across years</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 22,
    padding: 18,
    gap: 14
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: -6
  },
  section: {
    gap: 8
  },
  sectionTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.4
  },
  emptyText: {
    fontSize: 13,
    fontWeight: '600'
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  chip: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  chipLabel: {
    fontSize: 12,
    fontWeight: '700'
  },
  chipValue: {
    fontSize: 14,
    fontWeight: '800'
  },
  trendWrap: {
    gap: 10
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    gap: 5
  },
  barScore: {
    fontSize: 11.5,
    fontWeight: '800'
  },
  barTrack: {
    width: '100%',
    maxWidth: 40,
    height: 76,
    borderRadius: 10,
    justifyContent: 'flex-end',
    overflow: 'hidden'
  },
  barFill: {
    width: '100%',
    borderRadius: 10
  },
  barLabel: {
    fontSize: 11,
    fontWeight: '700'
  },
  bestWorstRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  highlightPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5
  },
  highlightLabel: {
    fontSize: 12,
    fontWeight: '700'
  },
  gradePill: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  gradeKey: {
    fontSize: 12,
    fontWeight: '800'
  },
  gradeCount: {
    fontSize: 13,
    fontWeight: '800'
  },
  plannerStack: {
    gap: 8
  },
  infoBox: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 2
  },
  plannerTarget: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5
  },
  infoBoxText: {
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 19
  },
  carryChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6
  },
  carryText: {
    fontSize: 12.5,
    fontWeight: '800'
  }
});
