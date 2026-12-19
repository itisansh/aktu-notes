import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Action from '../components/Action';
import { BackIcon } from '../components/StudyArtwork';
import { Text, TextInput } from '../components/Typography';
import {
  AKTU_GRADE_POINTS,
  AKTU_GRADES,
  calculateCgpa,
  calculateSgpa,
  MAX_CGPA_SEMESTERS,
  MAX_SGPA_SUBJECTS
} from '../services/calculator';
import type { AktuGrade } from '../services/calculator';
import {
  clearCalculatorHistory,
  loadCalculatorHistory,
  saveCalculatorHistory
} from '../services/calculator-history';
import type { CalculatorHistoryEntry, CalculatorMode } from '../services/calculator-history-model';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';

interface SgpaRowDraft {
  id: string;
  credits: string;
  grade: AktuGrade | '';
}

interface CgpaRowDraft {
  id: string;
  sgpa: string;
  credits: string;
}

interface CalculatorScreenProps {
  theme: ThemeMode;
  onClose: () => void;
  initialTab?: 'sgpa' | 'cgpa';
  prefillSemester?: { sgpa: number; credits: number } | null;
}

function sanitizeDecimalInput(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, '');
  const dotIndex = cleaned.indexOf('.');
  if (dotIndex === -1) return cleaned.slice(0, 6);
  const whole = cleaned.slice(0, dotIndex + 1);
  const fraction = cleaned.slice(dotIndex + 1).replace(/\./g, '').slice(0, 2);
  return `${whole}${fraction}`.slice(0, 7);
}

function parsePositiveNumber(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return Number.NaN;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function isValidPrefill(
  prefill: { sgpa: number; credits: number } | null | undefined
): prefill is { sgpa: number; credits: number } {
  if (!prefill) return false;
  return (
    typeof prefill.sgpa === 'number' &&
    Number.isFinite(prefill.sgpa) &&
    prefill.sgpa >= 0 &&
    prefill.sgpa <= 10 &&
    typeof prefill.credits === 'number' &&
    Number.isFinite(prefill.credits) &&
    prefill.credits > 0
  );
}

function formatNumberCompact(value: number): string {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0$/, '');
}

function formatHistoryTimestamp(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

export default function CalculatorScreen({
  theme,
  onClose,
  initialTab = 'sgpa',
  prefillSemester = null
}: CalculatorScreenProps) {
  const palette = getTheme(theme);
  const rowCounterRef = useRef(1);
  const mountedRef = useRef(true);

  const nextRowId = useCallback((prefix: string) => {
    rowCounterRef.current += 1;
    return `${prefix}-${rowCounterRef.current}`;
  }, []);

  const [activeTab, setActiveTab] = useState<CalculatorMode>(initialTab === 'cgpa' ? 'cgpa' : 'sgpa');
  const [sgpaRows, setSgpaRows] = useState<SgpaRowDraft[]>(() => [
    { id: 'sgpa-init-1', credits: '', grade: '' }
  ]);
  const [cgpaRows, setCgpaRows] = useState<CgpaRowDraft[]>(() => {
    if (isValidPrefill(prefillSemester)) {
      return [
        {
          id: 'cgpa-init-1',
          sgpa: prefillSemester.sgpa.toFixed(2),
          credits: formatNumberCompact(prefillSemester.credits)
        }
      ];
    }
    return [{ id: 'cgpa-init-1', sgpa: '', credits: '' }];
  });

  const [sgpaError, setSgpaError] = useState('');
  const [cgpaError, setCgpaError] = useState('');
  const [history, setHistory] = useState<CalculatorHistoryEntry[]>([]);
  const [saveNotice, setSaveNotice] = useState('');

  useEffect(() => {
    mountedRef.current = true;
    void loadCalculatorHistory().then((entries) => {
      if (mountedRef.current) setHistory(entries);
    });
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => {
      listener.remove();
    };
  }, [onClose]);

  const liveSgpaOutcome = useMemo(
    () =>
      calculateSgpa(
        sgpaRows.map((row) => ({
          credits: parsePositiveNumber(row.credits),
          grade: row.grade
        }))
      ),
    [sgpaRows]
  );

  const liveCgpaOutcome = useMemo(
    () =>
      calculateCgpa(
        cgpaRows.map((row) => ({
          sgpa: parsePositiveNumber(row.sgpa),
          credits: parsePositiveNumber(row.credits)
        }))
      ),
    [cgpaRows]
  );

  const displayedSgpa = liveSgpaOutcome.valid ? liveSgpaOutcome : null;
  const displayedCgpa = liveCgpaOutcome.valid ? liveCgpaOutcome : null;

  function handleSelectTab(tab: CalculatorMode) {
    setActiveTab(tab);
    setSaveNotice('');
  }

  function handleAddSubject() {
    if (sgpaRows.length >= MAX_SGPA_SUBJECTS) return;
    setSgpaRows((prev) => [...prev, { id: nextRowId('sgpa'), credits: '', grade: '' }]);
    setSgpaError('');
    setSaveNotice('');
  }

  function handleRemoveSubject(id: string) {
    if (sgpaRows.length <= 1) return;
    setSgpaRows((prev) => prev.filter((row) => row.id !== id));
    setSgpaError('');
    setSaveNotice('');
  }

  function handleUpdateSubjectCredits(id: string, raw: string) {
    const next = sanitizeDecimalInput(raw);
    setSgpaRows((prev) => prev.map((row) => (row.id === id ? { ...row, credits: next } : row)));
    if (sgpaError) setSgpaError('');
    if (saveNotice) setSaveNotice('');
  }

  function handleSelectSubjectGrade(id: string, grade: AktuGrade) {
    setSgpaRows((prev) => prev.map((row) => (row.id === id ? { ...row, grade } : row)));
    if (sgpaError) setSgpaError('');
    if (saveNotice) setSaveNotice('');
  }

  function handleResetSgpa() {
    setSgpaRows([{ id: nextRowId('sgpa'), credits: '', grade: '' }]);
    setSgpaError('');
    setSaveNotice('');
  }

  async function handleCalculateSgpa() {
    if (!liveSgpaOutcome.valid) {
      setSgpaError(liveSgpaOutcome.error);
      setSaveNotice('');
      return;
    }
    setSgpaError('');
    const summary = `${liveSgpaOutcome.subjectCount} ${
      liveSgpaOutcome.subjectCount === 1 ? 'subject' : 'subjects'
    } · ${formatNumberCompact(liveSgpaOutcome.totalCredits)} cr · ${formatNumberCompact(
      liveSgpaOutcome.totalGradePoints
    )} pts`;
    const updated = await saveCalculatorHistory({
      mode: 'sgpa',
      value: liveSgpaOutcome.sgpa,
      totalCredits: liveSgpaOutcome.totalCredits,
      totalPoints: liveSgpaOutcome.totalGradePoints,
      itemCount: liveSgpaOutcome.subjectCount,
      summary
    });
    if (mountedRef.current) {
      setHistory(updated);
      setSaveNotice(`Saved SGPA ${liveSgpaOutcome.formattedSgpa} to device history.`);
    }
  }

  function handleAddSemester() {
    if (cgpaRows.length >= MAX_CGPA_SEMESTERS) return;
    setCgpaRows((prev) => [...prev, { id: nextRowId('cgpa'), sgpa: '', credits: '' }]);
    setCgpaError('');
    setSaveNotice('');
  }

  function handleRemoveSemester(id: string) {
    if (cgpaRows.length <= 1) return;
    setCgpaRows((prev) => prev.filter((row) => row.id !== id));
    setCgpaError('');
    setSaveNotice('');
  }

  function handleUpdateSemesterField(id: string, field: 'sgpa' | 'credits', raw: string) {
    const next = sanitizeDecimalInput(raw);
    setCgpaRows((prev) => prev.map((row) => (row.id === id ? { ...row, [field]: next } : row)));
    if (cgpaError) setCgpaError('');
    if (saveNotice) setSaveNotice('');
  }

  function handleResetCgpa() {
    setCgpaRows([{ id: nextRowId('cgpa'), sgpa: '', credits: '' }]);
    setCgpaError('');
    setSaveNotice('');
  }

  async function handleCalculateCgpa() {
    if (!liveCgpaOutcome.valid) {
      setCgpaError(liveCgpaOutcome.error);
      setSaveNotice('');
      return;
    }
    setCgpaError('');
    const summary = `${liveCgpaOutcome.semesterCount} ${
      liveCgpaOutcome.semesterCount === 1 ? 'semester' : 'semesters'
    } · ${formatNumberCompact(liveCgpaOutcome.totalCredits)} cr · ${formatNumberCompact(
      liveCgpaOutcome.totalWeightedPoints
    )} pts`;
    const updated = await saveCalculatorHistory({
      mode: 'cgpa',
      value: liveCgpaOutcome.cgpa,
      totalCredits: liveCgpaOutcome.totalCredits,
      totalPoints: liveCgpaOutcome.totalWeightedPoints,
      itemCount: liveCgpaOutcome.semesterCount,
      summary
    });
    if (mountedRef.current) {
      setHistory(updated);
      setSaveNotice(`Saved CGPA ${liveCgpaOutcome.formattedCgpa} to device history.`);
    }
  }

  async function handleClearHistory() {
    await clearCalculatorHistory();
    if (mountedRef.current) {
      setHistory([]);
      setSaveNotice('');
    }
  }

  return (
    <SafeAreaView style={[s.root, { backgroundColor: palette.panel }]}>
      <View style={[s.header, { borderBottomColor: palette.lineSoft }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={6}
          onPress={onClose}
          style={({ pressed }) => [
            s.backIconBtn,
            { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
            pressed && { opacity: 0.72 }
          ]}
        >
          <BackIcon color={palette.text} size={20} />
        </Pressable>
        <View style={s.grow}>
          <Text style={[s.brand, { color: palette.accentStrong }]}>OFFLINE CALCULATOR</Text>
          <Text numberOfLines={1} style={[s.title, { color: palette.text }]}>
            SGPA &amp; CGPA
          </Text>
        </View>
        <View style={[s.badge, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
          <Text style={[s.badgeText, { color: palette.muted }]}>10-POINT</Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={s.root}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Text style={[s.subtitle, { color: palette.muted }]}>
          AKTU 10-point credit-weighted scale. Works completely offline on your device.
        </Text>

        <View style={[s.tabBar, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
          {(['sgpa', 'cgpa'] as const).map((tab) => {
            const active = activeTab === tab;
            return (
              <Pressable
                key={tab}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => handleSelectTab(tab)}
                style={({ pressed }) => [
                  s.tabButton,
                  active && { backgroundColor: palette.ink },
                  pressed && !active && { opacity: 0.78 }
                ]}
              >
                <Text style={[s.tabLabel, { color: active ? palette.inkText : palette.muted }]}>
                  {tab === 'sgpa' ? 'SGPA (Subjects)' : 'CGPA (Semesters)'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={[s.scaleStrip, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
          <Text style={[s.scaleTitle, { color: palette.faint }]}>AKTU GRADE POINTS</Text>
          <View style={s.scaleRow}>
            {AKTU_GRADES.map((grade) => (
              <View
                key={grade}
                style={[s.scaleChip, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}
              >
                <Text style={[s.scaleChipText, { color: palette.text }]}>
                  {grade}={AKTU_GRADE_POINTS[grade]}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {activeTab === 'sgpa' ? (
          <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <View style={s.cardHeaderRow}>
              <Text style={[s.cardTitle, { color: palette.text }]}>
                Subjects ({sgpaRows.length}/{MAX_SGPA_SUBJECTS})
              </Text>
              <Pressable accessibilityRole="button" onPress={handleResetSgpa}>
                <Text style={[s.clearText, { color: palette.accentStrong }]}>Reset</Text>
              </Pressable>
            </View>

            {sgpaRows.map((row, index) => (
              <View
                key={row.id}
                style={[s.rowCard, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}
              >
                <View style={s.rowHeader}>
                  <Text style={[s.rowTitle, { color: palette.text }]}>Subject {index + 1}</Text>
                  {sgpaRows.length > 1 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove Subject ${index + 1}`}
                      onPress={() => handleRemoveSubject(row.id)}
                    >
                      <Text style={[s.removeText, { color: palette.danger }]}>Remove</Text>
                    </Pressable>
                  ) : null}
                </View>

                <View style={s.creditsRow}>
                  <View style={s.creditsField}>
                    <Text style={[s.fieldLabel, { color: palette.faint }]}>CREDITS</Text>
                    <TextInput
                      accessibilityLabel={`Subject ${index + 1} Credits`}
                      placeholder="e.g. 4"
                      placeholderTextColor={palette.faint}
                      keyboardType="decimal-pad"
                      value={row.credits}
                      onChangeText={(text) => handleUpdateSubjectCredits(row.id, text)}
                      returnKeyType="done"
                      style={[
                        s.input,
                        { backgroundColor: palette.card, borderColor: palette.line, color: palette.text }
                      ]}
                    />
                  </View>
                  <View style={s.gradeReadout}>
                    <Text style={[s.fieldLabel, { color: palette.faint }]}>POINTS</Text>
                    <View
                      style={[
                        s.pointsPill,
                        { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }
                      ]}
                    >
                      <Text style={[s.pointsValue, { color: palette.text }]}>
                        {row.grade ? `${row.grade} (${AKTU_GRADE_POINTS[row.grade]})` : 'Select grade'}
                      </Text>
                    </View>
                  </View>
                </View>

                <Text style={[s.fieldLabel, { color: palette.faint }]}>GRADE</Text>
                <View style={s.gradeGrid}>
                  {AKTU_GRADES.map((grade) => {
                    const selected = row.grade === grade;
                    return (
                      <Pressable
                        key={grade}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        accessibilityLabel={`Subject ${index + 1} Grade ${grade}`}
                        onPress={() => handleSelectSubjectGrade(row.id, grade)}
                        style={({ pressed }) => [
                          s.gradeChip,
                          {
                            backgroundColor: selected ? palette.ink : palette.card,
                            borderColor: selected ? palette.ink : palette.line
                          },
                          pressed && !selected && { opacity: 0.78 }
                        ]}
                      >
                        <Text
                          style={[
                            s.gradeChipText,
                            { color: selected ? palette.inkText : palette.text }
                          ]}
                        >
                          {grade}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}

            {sgpaError ? (
              <Text accessibilityLiveRegion="polite" style={[s.errorText, { color: palette.danger }]}>
                {sgpaError}
              </Text>
            ) : null}

            <View style={s.buttonRow}>
              <View style={s.half}>
                <Action
                  label={
                    sgpaRows.length >= MAX_SGPA_SUBJECTS ? 'Max 15 Subjects' : '+ Add subject'
                  }
                  secondary
                  theme={theme}
                  disabled={sgpaRows.length >= MAX_SGPA_SUBJECTS}
                  onPress={handleAddSubject}
                />
              </View>
              <View style={s.half}>
                <Action label="Calculate SGPA" theme={theme} onPress={() => void handleCalculateSgpa()} />
              </View>
            </View>

            {displayedSgpa ? (
              <View
                style={[
                  s.resultBox,
                  { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }
                ]}
              >
                <View style={s.resultTopRow}>
                  <View style={s.grow}>
                    <Text style={[s.resultCaption, { color: palette.bannerText }]}>WORKED SGPA</Text>
                    <Text style={[s.resultFormula, { color: palette.muted }]}>
                      {formatNumberCompact(displayedSgpa.totalGradePoints)} /{' '}
                      {formatNumberCompact(displayedSgpa.totalCredits)} = {displayedSgpa.formattedSgpa}
                    </Text>
                  </View>
                  <Text style={[s.resultValue, { color: palette.text }]}>
                    {displayedSgpa.formattedSgpa}
                  </Text>
                </View>
                <View style={[s.metricsRow, { borderTopColor: palette.lineSoft }]}>
                  <View style={s.metricCell}>
                    <Text style={[s.metricLabel, { color: palette.faint }]}>TOTAL CREDITS</Text>
                    <Text style={[s.metricValue, { color: palette.text }]}>
                      {formatNumberCompact(displayedSgpa.totalCredits)}
                    </Text>
                  </View>
                  <View style={s.metricCell}>
                    <Text style={[s.metricLabel, { color: palette.faint }]}>TOTAL GRADE POINTS</Text>
                    <Text style={[s.metricValue, { color: palette.text }]}>
                      {formatNumberCompact(displayedSgpa.totalGradePoints)}
                    </Text>
                  </View>
                </View>
              </View>
            ) : (
              <Text style={[s.tipText, { color: palette.faint }]}>
                Grade F adds 0 grade points while keeping its credits in the denominator.
              </Text>
            )}
          </View>
        ) : (
          <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <View style={s.cardHeaderRow}>
              <Text style={[s.cardTitle, { color: palette.text }]}>
                Semesters ({cgpaRows.length}/{MAX_CGPA_SEMESTERS})
              </Text>
              <Pressable accessibilityRole="button" onPress={handleResetCgpa}>
                <Text style={[s.clearText, { color: palette.accentStrong }]}>Reset</Text>
              </Pressable>
            </View>

            {cgpaRows.map((row, index) => (
              <View
                key={row.id}
                style={[s.rowCard, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}
              >
                <View style={s.rowHeader}>
                  <Text style={[s.rowTitle, { color: palette.text }]}>Semester {index + 1}</Text>
                  {cgpaRows.length > 1 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove Semester ${index + 1}`}
                      onPress={() => handleRemoveSemester(row.id)}
                    >
                      <Text style={[s.removeText, { color: palette.danger }]}>Remove</Text>
                    </Pressable>
                  ) : null}
                </View>

                <View style={s.buttonRow}>
                  <View style={s.half}>
                    <Text style={[s.fieldLabel, { color: palette.faint }]}>SGPA (0–10)</Text>
                    <TextInput
                      accessibilityLabel={`Semester ${index + 1} SGPA`}
                      placeholder="e.g. 8.20"
                      placeholderTextColor={palette.faint}
                      keyboardType="decimal-pad"
                      value={row.sgpa}
                      onChangeText={(text) => handleUpdateSemesterField(row.id, 'sgpa', text)}
                      returnKeyType="done"
                      style={[
                        s.input,
                        { backgroundColor: palette.card, borderColor: palette.line, color: palette.text }
                      ]}
                    />
                  </View>
                  <View style={s.half}>
                    <Text style={[s.fieldLabel, { color: palette.faint }]}>TOTAL CREDITS</Text>
                    <TextInput
                      accessibilityLabel={`Semester ${index + 1} Credits`}
                      placeholder="e.g. 25"
                      placeholderTextColor={palette.faint}
                      keyboardType="decimal-pad"
                      value={row.credits}
                      onChangeText={(text) => handleUpdateSemesterField(row.id, 'credits', text)}
                      returnKeyType="done"
                      style={[
                        s.input,
                        { backgroundColor: palette.card, borderColor: palette.line, color: palette.text }
                      ]}
                    />
                  </View>
                </View>
              </View>
            ))}

            {cgpaError ? (
              <Text accessibilityLiveRegion="polite" style={[s.errorText, { color: palette.danger }]}>
                {cgpaError}
              </Text>
            ) : null}

            <View style={s.buttonRow}>
              <View style={s.half}>
                <Action
                  label={
                    cgpaRows.length >= MAX_CGPA_SEMESTERS ? 'Max 10 Semesters' : '+ Add semester'
                  }
                  secondary
                  theme={theme}
                  disabled={cgpaRows.length >= MAX_CGPA_SEMESTERS}
                  onPress={handleAddSemester}
                />
              </View>
              <View style={s.half}>
                <Action label="Calculate CGPA" theme={theme} onPress={() => void handleCalculateCgpa()} />
              </View>
            </View>

            {displayedCgpa ? (
              <View
                style={[
                  s.resultBox,
                  { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }
                ]}
              >
                <View style={s.resultTopRow}>
                  <View style={s.grow}>
                    <Text style={[s.resultCaption, { color: palette.bannerText }]}>WORKED CGPA</Text>
                    <Text style={[s.resultFormula, { color: palette.muted }]}>
                      {formatNumberCompact(displayedCgpa.totalWeightedPoints)} /{' '}
                      {formatNumberCompact(displayedCgpa.totalCredits)} = {displayedCgpa.formattedCgpa}
                    </Text>
                  </View>
                  <Text style={[s.resultValue, { color: palette.text }]}>
                    {displayedCgpa.formattedCgpa}
                  </Text>
                </View>
                <View style={[s.metricsRow, { borderTopColor: palette.lineSoft }]}>
                  <View style={s.metricCell}>
                    <Text style={[s.metricLabel, { color: palette.faint }]}>TOTAL CREDITS</Text>
                    <Text style={[s.metricValue, { color: palette.text }]}>
                      {formatNumberCompact(displayedCgpa.totalCredits)}
                    </Text>
                  </View>
                  <View style={s.metricCell}>
                    <Text style={[s.metricLabel, { color: palette.faint }]}>WEIGHTED POINTS</Text>
                    <Text style={[s.metricValue, { color: palette.text }]}>
                      {formatNumberCompact(displayedCgpa.totalWeightedPoints)}
                    </Text>
                  </View>
                </View>
              </View>
            ) : (
              <Text style={[s.tipText, { color: palette.faint }]}>
                Enter your SGPA and total credits for each completed semester.
              </Text>
            )}
          </View>
        )}

        {saveNotice ? (
          <Text accessibilityLiveRegion="polite" style={[s.noticeText, { color: palette.greenInk }]}>
            {saveNotice}
          </Text>
        ) : null}

        <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
          <View style={s.cardHeaderRow}>
            <Text style={[s.cardTitle, { color: palette.text }]}>Recent History</Text>
            <Pressable
              accessibilityRole="button"
              disabled={history.length === 0}
              onPress={() => void handleClearHistory()}
            >
              <Text
                style={[
                  s.clearText,
                  { color: history.length === 0 ? palette.faint : palette.accentStrong }
                ]}
              >
                Clear history
              </Text>
            </Pressable>
          </View>

          {history.length === 0 ? (
            <Text style={[s.muted, { color: palette.muted }]}>
              No saved calculations yet. Up to 10 calculations stay locally on this phone only.
            </Text>
          ) : (
            <View style={s.historyList}>
              {history.map((item) => (
                <View
                  key={item.id}
                  style={[s.historyRow, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}
                >
                  <View style={[s.modePill, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
                    <Text style={[s.modePillText, { color: palette.accentStrong }]}>
                      {item.mode.toUpperCase()}
                    </Text>
                  </View>
                  <View style={s.grow}>
                    <Text style={[s.historySummary, { color: palette.text }]}>{item.summary}</Text>
                    <Text style={[s.historyTime, { color: palette.faint }]}>
                      {formatHistoryTimestamp(item.createdAt)}
                    </Text>
                  </View>
                  <Text style={[s.historyValue, { color: palette.text }]}>{item.formattedValue}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  backIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  header: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 12,
    borderBottomWidth: 1
  },
  grow: { flex: 1, minWidth: 0 },
  brand: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  title: { fontSize: 22, fontWeight: '800', marginTop: 2 },
  subtitle: { fontSize: 13.5, lineHeight: 20 },
  body: { padding: 20, gap: 14, paddingBottom: 40 },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4
  },
  badgeText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.7 },
  tabBar: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 16,
    padding: 4,
    gap: 4
  },
  tabButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10
  },
  tabLabel: { fontSize: 13.5, fontWeight: '800' },
  scaleStrip: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 12,
    gap: 8
  },
  scaleTitle: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8 },
  scaleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  scaleChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4
  },
  scaleChipText: { fontSize: 11.5, fontWeight: '700' },
  card: { borderWidth: 1, borderRadius: 18, padding: 16, gap: 14 },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  cardTitle: { fontSize: 16.5, fontWeight: '800', flexShrink: 1 },
  clearText: { fontSize: 12.5, fontWeight: '700' },
  rowCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 13,
    gap: 8
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  rowTitle: { fontSize: 14, fontWeight: '800' },
  removeText: { fontSize: 12.5, fontWeight: '700' },
  creditsRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-end' },
  creditsField: { flex: 1, gap: 4 },
  gradeReadout: { flex: 1, gap: 4 },
  fieldLabel: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8 },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15.5,
    fontWeight: '700'
  },
  pointsPill: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center'
  },
  pointsValue: { fontSize: 13.5, fontWeight: '700' },
  gradeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7
  },
  gradeChip: {
    minWidth: 42,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  gradeChipText: { fontSize: 13, fontWeight: '800' },
  buttonRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  half: { flex: 1, gap: 4 },
  errorText: { fontSize: 13, fontWeight: '600', lineHeight: 19 },
  noticeText: { fontSize: 12.5, fontWeight: '700', textAlign: 'center' },
  tipText: { fontSize: 12, lineHeight: 17, fontWeight: '500' },
  muted: { fontSize: 13.5, lineHeight: 20 },
  resultBox: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 12
  },
  resultTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12
  },
  resultCaption: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.9 },
  resultFormula: { fontSize: 12.5, fontWeight: '600', marginTop: 3 },
  resultValue: { fontSize: 30, fontWeight: '800', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  metricsRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 12
  },
  metricCell: { flex: 1, gap: 2 },
  metricLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  metricValue: { fontSize: 15, fontWeight: '800' },
  historyList: { gap: 8 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  modePill: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  modePillText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6 },
  historySummary: { fontSize: 13, fontWeight: '700' },
  historyTime: { fontSize: 11.5, fontWeight: '500', marginTop: 1 },
  historyValue: { fontSize: 18, fontWeight: '800' }
});
