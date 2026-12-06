import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import Action from '../components/Action';
import OfficialPortalModal from '../components/result/OfficialPortalModal';
import ResultPdfModal from '../components/result/ResultPdfModal';
import SgpaTrend from '../components/result/SgpaTrend';
import StudentHeaderCard, { OverallSummaryCard } from '../components/result/StudentHeaderCard';
import YearCard from '../components/result/YearCard';
import { Text, TextInput } from '../components/Typography';
import {
  fetchResultHealth,
  fetchResultNoDob,
  ResultApiError
} from '../services/result-api';
import { sanitizeRollInput, validateRollNumber } from '../services/result-calc';
import type { AktuResultPayload, ResultHealthStatus } from '../services/result-calc';
import { RESULT_DISCLAIMER } from '../services/result-detail';
import { clearRecentRolls, loadRecentRolls, saveRecentRoll } from '../services/result-history';
import { downloadResultPdf, resultPdfExists, shareResultPdf } from '../services/result-pdf';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';

type LocalTempPdf = {
  rollNo: string;
  filePath: string;
  expiresAt: string | null;
};

export default function ResultsScreen({
  theme,
  initialRollNumber,
  online,
  onClose
}: {
  theme: ThemeMode;
  initialRollNumber: string;
  online: boolean;
  onClose: () => void;
}) {
  const palette = getTheme(theme);
  const [rollInput, setRollInput] = useState(() => sanitizeRollInput(initialRollNumber || ''));
  const [recentRolls, setRecentRolls] = useState<string[]>([]);
  const [health, setHealth] = useState<ResultHealthStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [noDobError, setNoDobError] = useState('');
  const [result, setResult] = useState<AktuResultPayload | null>(null);
  const [officialOpen, setOfficialOpen] = useState(false);

  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [pdfFile, setPdfFile] = useState<LocalTempPdf | null>(null);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfSharing, setPdfSharing] = useState(false);
  const [pdfShareNotice, setPdfShareNotice] = useState('');

  const controllerRef = useRef<AbortController | null>(null);
  const pdfControllerRef = useRef<AbortController | null>(null);
  const modalSwitchTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    void loadRecentRolls().then(setRecentRolls);
  }, []);

  useEffect(() => {
    if (!online) return;
    const controller = new AbortController();
    fetchResultHealth(controller.signal)
      .then(setHealth)
      .catch(() => {});
    return () => controller.abort();
  }, [online]);

  const handleBack = useCallback(() => {
    if (pdfModalOpen) {
      setPdfModalOpen(false);
      return true;
    }
    if (officialOpen) {
      setOfficialOpen(false);
      return true;
    }
    if (result) {
      pdfControllerRef.current?.abort();
      setResult(null);
      setPdfError('');
      setPdfShareNotice('');
      setPdfFile(null);
      return true;
    }
    onClose();
    return true;
  }, [officialOpen, onClose, pdfModalOpen, result]);

  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => {
      listener.remove();
    };
  }, [handleBack]);

  useEffect(() => {
    return () => {
      clearTimeout(modalSwitchTimerRef.current);
      controllerRef.current?.abort();
      pdfControllerRef.current?.abort();
    };
  }, []);

  const noDobDown = health !== null && health.noDobProvider !== 'up';
  const hasDownloadedTempPdf = Boolean(result && pdfFile && pdfFile.rollNo === result.rollNo);

  function handleRollChange(next: string) {
    setRollInput(sanitizeRollInput(next));
    if (validationError) setValidationError('');
  }

  function openOfficial() {
    if (result) {
      setOfficialOpen(true);
      return;
    }
    const check = validateRollNumber(rollInput);
    if (!check.valid) {
      setValidationError(check.error || 'Enter 13-digit university roll number.');
      return;
    }
    setValidationError('');
    void saveRecentRoll(check.rollNo).then(setRecentRolls);
    setOfficialOpen(true);
  }

  async function checkWithoutDob() {
    const check = validateRollNumber(rollInput);
    if (!check.valid) {
      setValidationError(check.error || 'Enter 13-digit university roll number.');
      return;
    }
    if (!online) {
      setNoDobError('Connect to the internet to check AKTU results.');
      return;
    }
    if (busy) return;

    controllerRef.current?.abort();
    pdfControllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusy(true);
    setValidationError('');
    setNoDobError('');
    setPdfError('');
    setPdfShareNotice('');
    setPdfFile(null);

    try {
      const data = await fetchResultNoDob(check.rollNo, controller.signal);
      setResult(data);
      void saveRecentRoll(check.rollNo).then(setRecentRolls);
    } catch (error) {
      if (error instanceof ResultApiError) {
        if (error.status === 502) {
          setHealth((prev) =>
            prev
              ? { ...prev, noDobProvider: 'down' }
              : { official: 'unknown', noDobProvider: 'down', providerUrlConfigured: false }
          );
        }
        setNoDobError(error.message);
      } else {
        setNoDobError('Could not check result without DOB right now. Try official View Result.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadPdf() {
    if (!result || pdfBusy) return;
    if (pdfFile && pdfFile.rollNo === result.rollNo) {
      if (await resultPdfExists(pdfFile.filePath)) {
        setPdfError('');
        setPdfModalOpen(true);
        return;
      }
      setPdfFile(null);
    }
    if (!online) {
      setPdfError('Connect to the internet to download your result PDF.');
      return;
    }

    pdfControllerRef.current?.abort();
    const controller = new AbortController();
    pdfControllerRef.current = controller;
    setPdfBusy(true);
    setPdfError('');
    setPdfShareNotice('');

    try {
      const outcome = await downloadResultPdf(result.rollNo, controller.signal);
      if (outcome.kind === 'direct') {
        try {
          await WebBrowser.openBrowserAsync(outcome.directUrl, {
            showTitle: true,
            enableDefaultShareMenuItem: true,
            toolbarColor: palette.panel,
            secondaryToolbarColor: palette.ink
          });
        } catch {
          try {
            await Linking.openURL(outcome.directUrl);
          } catch {
            setPdfError('Could not open direct AKTU marksheet link. Try Check Official.');
          }
        }
        return;
      }

      setPdfFile({
        rollNo: result.rollNo,
        filePath: outcome.filePath,
        expiresAt: outcome.expiresAt
      });
      setPdfModalOpen(true);
    } catch (error) {
      if (error instanceof ResultApiError) {
        if (error.code === 'ABORTED') return;
        setPdfError(error.message);
      } else {
        setPdfError('Could not download result PDF right now. Try Check Official.');
      }
    } finally {
      setPdfBusy(false);
    }
  }

  async function handleSharePdf() {
    if (!pdfFile || pdfSharing) return;
    setPdfSharing(true);
    setPdfShareNotice('');
    try {
      const outcome = await shareResultPdf(pdfFile.filePath, pdfFile.rollNo);
      setPdfShareNotice(outcome.message);
    } finally {
      setPdfSharing(false);
    }
  }

  async function handleClearRecent() {
    await clearRecentRolls();
    setRecentRolls([]);
  }

  const activeRollNo = result?.rollNo || rollInput;

  return (
    <SafeAreaView style={[s.root, { backgroundColor: palette.panel }]}>
      <View style={[s.header, result ? [s.detailHeaderBorder, { borderBottomColor: palette.lineSoft }] : null]}>
        <Action label="← Back" onPress={handleBack} secondary theme={theme} disabled={busy} />
        <View style={s.grow}>
          <Text style={[s.brand, { color: palette.accentStrong }]}>
            {result ? 'AKTU RESULT DETAIL' : 'AKTU ONE-VIEW'}
          </Text>
          <Text numberOfLines={1} style={[s.title, { color: palette.text }]}>
            {result ? `Roll No. ${result.rollNo}` : 'AKTU Result'}
          </Text>
        </View>
      </View>

      {result ? (
        <>
          <ScrollView contentContainerStyle={s.detailBody}>
            <StudentHeaderCard result={result} theme={theme} />
            <OverallSummaryCard result={result} theme={theme} />

            {result.years.length > 0 ? (
              result.years.map((yearItem, index) => (
                <YearCard key={`${yearItem.year}-${yearItem.session || index}`} year={yearItem} theme={theme} />
              ))
            ) : (
              <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
                <Text style={[s.muted, { color: palette.muted }]}>
                  No year-wise breakdown was returned for this roll number.
                </Text>
              </View>
            )}

            <SgpaTrend result={result} theme={theme} />

            <Text style={[s.disclaimer, { color: palette.faint }]}>{RESULT_DISCLAIMER}</Text>
          </ScrollView>

          <View style={[s.stickyBar, { backgroundColor: palette.card, borderTopColor: palette.lineSoft }]}>
            {pdfError ? (
              <View style={[s.pdfNoticeBox, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
                <Text accessibilityLiveRegion="polite" style={[s.pdfErrorText, { color: palette.danger }]}>
                  {pdfError}
                </Text>
              </View>
            ) : pdfShareNotice ? (
              <View style={[s.pdfNoticeBox, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
                <Text accessibilityLiveRegion="polite" style={[s.pdfNoticeText, { color: palette.text }]}>
                  {pdfShareNotice}
                </Text>
              </View>
            ) : null}

            <View style={s.stickyBtnRow}>
              <View style={s.stickyBtn}>
                <Action
                  label={pdfBusy ? 'Downloading…' : hasDownloadedTempPdf ? 'View PDF' : 'Download PDF'}
                  theme={theme}
                  disabled={pdfBusy}
                  onPress={() => void handleDownloadPdf()}
                />
              </View>
              <View style={s.stickyBtn}>
                <Action
                  label={pdfSharing ? 'Sharing…' : 'Share PDF'}
                  secondary
                  theme={theme}
                  disabled={!hasDownloadedTempPdf || pdfSharing}
                  onPress={() => void handleSharePdf()}
                />
              </View>
              <View style={s.stickyBtn}>
                <Action label="Check Official" secondary theme={theme} onPress={openOfficial} />
              </View>
            </View>
          </View>
        </>
      ) : (
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          <Text style={[s.subtitle, { color: palette.muted }]}>
            Check OneView result. Official portal needs DOB + captcha. No-DOB is a faster shortcut — cross-check on
            official if marks look wrong.
          </Text>

          <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <Text style={[s.fieldLabel, { color: palette.faint }]}>UNIVERSITY ROLL NUMBER (13 DIGITS)</Text>
            <TextInput
              accessibilityLabel="University Roll Number"
              placeholder="e.g. 2400540100043"
              placeholderTextColor={palette.faint}
              keyboardType="number-pad"
              maxLength={13}
              value={rollInput}
              onChangeText={handleRollChange}
              editable={!busy}
              returnKeyType="done"
              style={[s.input, { backgroundColor: palette.panel, borderColor: palette.line, color: palette.text }]}
            />
            {validationError ? (
              <Text accessibilityLiveRegion="polite" style={[s.errorText, { color: palette.danger }]}>
                {validationError}
              </Text>
            ) : null}

            {recentRolls.length > 0 ? (
              <View style={s.recentWrap}>
                <View style={s.recentHeader}>
                  <Text style={[s.recentLabel, { color: palette.faint }]}>RECENT ON THIS DEVICE</Text>
                  <Pressable accessibilityRole="button" onPress={() => void handleClearRecent()}>
                    <Text style={[s.clearText, { color: palette.accentStrong }]}>Clear</Text>
                  </Pressable>
                </View>
                <View style={s.chipRow}>
                  {recentRolls.map((roll) => (
                    <Pressable
                      key={roll}
                      accessibilityRole="button"
                      onPress={() => handleRollChange(roll)}
                      style={({ pressed }) => [
                        s.chip,
                        { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
                        pressed && { opacity: 0.78 }
                      ]}
                    >
                      <Text style={[s.chipText, { color: palette.text }]}>{roll}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            <View style={s.btnStack}>
              <Action label="VIEW RESULT" theme={theme} onPress={openOfficial} disabled={busy} />
              <Action
                label={
                  busy
                    ? 'Checking without DOB…'
                    : noDobDown
                      ? 'No-DOB is down right now — use View Result'
                      : 'VIEW RESULT WITHOUT DOB'
                }
                secondary
                theme={theme}
                onPress={() => void checkWithoutDob()}
                disabled={busy || noDobDown}
              />
              <Text style={[s.hintText, { color: palette.faint }]}>If one doesn&apos;t work, try the other.</Text>
            </View>

            {busy && <ActivityIndicator color={palette.accent} style={s.spinner} />}

            {noDobError ? (
              <View style={[s.errorBox, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
                <Text accessibilityLiveRegion="polite" style={[s.errorText, { color: palette.danger }]}>
                  {noDobError}
                </Text>
                <Action label="Try official (with DOB)" theme={theme} onPress={openOfficial} />
              </View>
            ) : null}
          </View>

          <View style={[s.emptyCard, { backgroundColor: palette.card, borderColor: palette.line }]}>
            <Text style={[s.emptyText, { color: palette.muted }]}>Enter your roll number above</Text>
          </View>
        </ScrollView>
      )}

      <OfficialPortalModal
        visible={officialOpen}
        theme={theme}
        rollNo={activeRollNo}
        noDobDown={noDobDown}
        onClose={() => setOfficialOpen(false)}
        onTryWithoutDob={() => {
          setResult(null);
          setPdfFile(null);
          setPdfError('');
          setPdfShareNotice('');
          void checkWithoutDob();
        }}
      />

      <ResultPdfModal
        visible={pdfModalOpen}
        theme={theme}
        rollNo={activeRollNo}
        filePath={pdfFile?.filePath || null}
        expiresAt={pdfFile?.expiresAt || null}
        sharing={pdfSharing}
        shareNotice={pdfShareNotice}
        onClose={() => setPdfModalOpen(false)}
        onShare={() => void handleSharePdf()}
        onCheckOfficial={() => {
          setPdfModalOpen(false);
          clearTimeout(modalSwitchTimerRef.current);
          modalSwitchTimerRef.current = setTimeout(() => {
            setOfficialOpen(true);
          }, 220);
        }}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 10
  },
  detailHeaderBorder: {
    borderBottomWidth: 1
  },
  grow: { flex: 1, minWidth: 0 },
  brand: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  title: { fontSize: 22, fontWeight: '800', marginTop: 2 },
  subtitle: { fontSize: 13.5, lineHeight: 20 },
  body: { padding: 20, gap: 14, paddingBottom: 40 },
  detailBody: { padding: 18, gap: 14, paddingBottom: 28 },
  card: { borderWidth: 1, borderRadius: 22, padding: 18, gap: 12 },
  fieldLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 12,
    fontSize: 16,
    fontWeight: '700'
  },
  recentWrap: { gap: 8 },
  recentHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  recentLabel: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8 },
  clearText: { fontSize: 12, fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { fontSize: 12.5, fontWeight: '700' },
  btnStack: { gap: 10, marginTop: 2 },
  hintText: { textAlign: 'center', fontSize: 12, fontWeight: '600' },
  spinner: { marginTop: 4 },
  errorBox: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  errorText: { fontSize: 13, fontWeight: '600', lineHeight: 19 },
  muted: { fontSize: 13.5, lineHeight: 20 },
  emptyCard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 20,
    padding: 22,
    alignItems: 'center',
    justifyContent: 'center'
  },
  emptyText: { fontSize: 14, fontWeight: '600' },
  disclaimer: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    paddingHorizontal: 8,
    paddingTop: 4
  },
  stickyBar: {
    borderTopWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8
  },
  pdfNoticeBox: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  pdfErrorText: {
    fontSize: 12.5,
    fontWeight: '700',
    lineHeight: 18
  },
  pdfNoticeText: {
    fontSize: 12.5,
    fontWeight: '700',
    lineHeight: 18
  },
  stickyBtnRow: {
    flexDirection: 'row',
    gap: 8
  },
  stickyBtn: {
    flex: 1
  }
});
