import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import Action from '../components/Action';
import PortalWebViewModal, { isInAppWebViewAvailable } from '../components/result/PortalWebViewModal';
import ResultPdfModal from '../components/result/ResultPdfModal';
import SgpaTrend from '../components/result/SgpaTrend';
import StudentHeaderCard, { OverallSummaryCard } from '../components/result/StudentHeaderCard';
import YearCard from '../components/result/YearCard';
import { Text, TextInput } from '../components/Typography';
import {
  fetchResultHealth,
  fetchResultNoDob,
  getNoDobMode,
  OFFICIAL_ERP_URL,
  OFFICIAL_ONEVIEW_URL,
  ResultApiError
} from '../services/result-api';
import { sanitizeRollInput, validateRollNumber } from '../services/result-calc';
import type { AktuResultPayload, ResultHealthStatus } from '../services/result-calc';
import { RESULT_DISCLAIMER } from '../services/result-detail';
import {
  formatUserFacingResultError,
  sanitizeDobInput,
  validateDob
} from '../services/result-dob';
import { clearSavedDob, loadSavedDob, saveSavedDob } from '../services/result-dob-storage';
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
  const [dobInput, setDobInput] = useState('');
  const [savedDob, setSavedDob] = useState('');
  const [dobError, setDobError] = useState('');
  const [dobNotice, setDobNotice] = useState('');
  const [recentRolls, setRecentRolls] = useState<string[]>([]);
  const [health, setHealth] = useState<ResultHealthStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [portalOpening, setPortalOpening] = useState(false);
  const [portalModalOpen, setPortalModalOpen] = useState(false);
  const [portalUrl, setPortalUrl] = useState(OFFICIAL_ONEVIEW_URL);
  const [portalError, setPortalError] = useState('');
  const [validationError, setValidationError] = useState('');
  const [noDobError, setNoDobError] = useState('');
  const [result, setResult] = useState<AktuResultPayload | null>(null);

  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [pdfFile, setPdfFile] = useState<LocalTempPdf | null>(null);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfSharing, setPdfSharing] = useState(false);
  const [pdfShareNotice, setPdfShareNotice] = useState('');

  const mountedRef = useRef(true);
  const controllerRef = useRef<AbortController | null>(null);
  const pdfControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    void loadRecentRolls().then((rolls) => {
      if (mountedRef.current) setRecentRolls(rolls);
    });
    void loadSavedDob().then((storedDob) => {
      if (mountedRef.current && storedDob) {
        setDobInput(storedDob);
        setSavedDob(storedDob);
      }
    });
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!online) return;
    const controller = new AbortController();
    fetchResultHealth(controller.signal)
      .then((nextHealth) => {
        if (mountedRef.current) setHealth(nextHealth);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [online]);

  const handleBack = useCallback(() => {
    if (portalModalOpen) {
      setPortalModalOpen(false);
      return true;
    }
    if (pdfModalOpen) {
      setPdfModalOpen(false);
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
  }, [onClose, pdfModalOpen, portalModalOpen, result]);

  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => {
      listener.remove();
    };
  }, [handleBack]);

  useEffect(() => {
    return () => {
      controllerRef.current?.abort();
      pdfControllerRef.current?.abort();
    };
  }, []);

  const noDobMode = getNoDobMode(health);
  const hasDownloadedTempPdf = Boolean(result && pdfFile && pdfFile.rollNo === result.rollNo);

  function handleRollChange(next: string) {
    setRollInput(sanitizeRollInput(next));
    if (validationError) setValidationError('');
  }

  function handleDobChange(next: string) {
    setDobInput(sanitizeDobInput(next));
    if (dobError) setDobError('');
    if (dobNotice) setDobNotice('');
  }

  async function handleSaveDob() {
    const outcome = await saveSavedDob(dobInput);
    if (!mountedRef.current) return;
    if (!outcome.saved) {
      setDobError(outcome.error || 'Enter date of birth in DD/MM/YYYY format.');
      setDobNotice('');
      return;
    }
    setDobInput(outcome.dob);
    setSavedDob(outcome.dob);
    setDobError('');
    setDobNotice('Saved on this device.');
  }

  async function handleClearDob() {
    await clearSavedDob();
    if (!mountedRef.current) return;
    setDobInput('');
    setSavedDob('');
    setDobError('');
    setDobNotice('');
  }

  function persistValidInputsSilently() {
    const rollCheck = validateRollNumber(rollInput);
    if (rollCheck.valid) {
      void saveRecentRoll(rollCheck.rollNo).then((rolls) => {
        if (mountedRef.current) setRecentRolls(rolls);
      });
    }
    const dobCheck = validateDob(dobInput);
    if (dobCheck.valid && dobCheck.dob !== savedDob) {
      void saveSavedDob(dobCheck.dob).then((outcome) => {
        if (mountedRef.current && outcome.saved) {
          setSavedDob(outcome.dob);
        }
      });
    }
  }

  async function openPortalUrl(url: string = OFFICIAL_ONEVIEW_URL, external = false) {
    if (!online) {
      setPortalError('Connect to the internet to open the AKTU Result Portal.');
      return;
    }
    persistValidInputsSilently();
    setPortalError('');
    if (!external) {
      if (isInAppWebViewAvailable()) {
        setPortalUrl(url);
        setPortalModalOpen(true);
        return;
      }
      if (portalOpening) return;
      setPortalOpening(true);
      try {
        await WebBrowser.openBrowserAsync(url, {
          showTitle: true,
          enableDefaultShareMenuItem: true,
          toolbarColor: palette.panel,
          secondaryToolbarColor: palette.ink
        });
        return;
      } catch {
        // Fall back to external browser if Chrome Custom Tabs / WebBrowser fails.
      } finally {
        if (mountedRef.current) setPortalOpening(false);
      }
    }
    try {
      await Linking.openURL(url);
    } catch {
      if (mountedRef.current) {
        setPortalError(
          external ? 'Could not launch an external browser on this device.' : 'Could not open the AKTU portal on this device.'
        );
      }
    }
  }

  async function checkWithoutDob() {
    if (noDobMode !== 'live') return;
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
      if (!mountedRef.current) return;
      setResult(data);
      void saveRecentRoll(check.rollNo).then((rolls) => {
        if (mountedRef.current) setRecentRolls(rolls);
      });
    } catch (error) {
      if (!mountedRef.current) return;
      if (error instanceof ResultApiError) {
        if (error.code === 'ABORTED') return;
        if (error.status === 502) {
          setHealth((prev) =>
            prev
              ? { ...prev, noDobProvider: 'down' }
              : { official: 'unknown', noDobProvider: 'down', providerUrlConfigured: true }
          );
        }
      }
      setNoDobError(formatUserFacingResultError(error));
    } finally {
      if (mountedRef.current) setBusy(false);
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
      if (!mountedRef.current) return;
      if (outcome.kind === 'direct') {
        await openPortalUrl(outcome.directUrl);
        return;
      }

      setPdfFile({
        rollNo: result.rollNo,
        filePath: outcome.filePath,
        expiresAt: outcome.expiresAt
      });
      setPdfModalOpen(true);
    } catch (error) {
      if (!mountedRef.current) return;
      if (error instanceof ResultApiError) {
        if (error.code === 'ABORTED') return;
        setPdfError(error.message);
      } else {
        setPdfError('Could not download result PDF right now. Try AKTU Result Portal.');
      }
    } finally {
      if (mountedRef.current) setPdfBusy(false);
    }
  }

  async function handleSharePdf() {
    if (!pdfFile || pdfSharing) return;
    setPdfSharing(true);
    setPdfShareNotice('');
    try {
      const outcome = await shareResultPdf(pdfFile.filePath, pdfFile.rollNo);
      if (mountedRef.current) setPdfShareNotice(outcome.message);
    } finally {
      if (mountedRef.current) setPdfSharing(false);
    }
  }

  async function handleClearRecent() {
    await clearRecentRolls();
    if (mountedRef.current) setRecentRolls([]);
  }

  const activeRollNo = result?.rollNo || rollInput;
  const savedRollValid = validateRollNumber(rollInput).valid;
  const displayDob = validateDob(dobInput).valid ? dobInput.trim() : savedDob;

  return (
    <SafeAreaView style={[s.root, { backgroundColor: palette.panel }]}>
      <View style={[s.header, { borderBottomColor: palette.lineSoft }]}>
        <Action label="← Back" onPress={handleBack} secondary theme={theme} disabled={busy} />
        <View style={s.grow}>
          <Text style={[s.brand, { color: palette.accentStrong }]}>
            {result ? 'AKTU RESULT DETAIL' : 'AKTU RESULT'}
          </Text>
          <Text numberOfLines={1} style={[s.title, { color: palette.text }]}>
            {result ? `Roll No. ${result.rollNo}` : 'Check AKTU Result'}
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
                <Action
                  label="Check Official"
                  secondary
                  theme={theme}
                  onPress={() => void openPortalUrl(OFFICIAL_ONEVIEW_URL)}
                />
              </View>
            </View>
          </View>
        </>
      ) : (
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          <Text style={[s.subtitle, { color: palette.muted }]}>
            Save your university details on this device and check your AKTU OneView result anytime.
          </Text>

          <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <View style={s.cardHeaderRow}>
              <Text style={[s.cardTitle, { color: palette.text }]}>Your Result Details</Text>
              <View
                style={[
                  s.badge,
                  noDobMode === 'live'
                    ? { backgroundColor: palette.cardAlt, borderColor: palette.green }
                    : { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }
                ]}
              >
                <Text
                  style={[
                    s.badgeText,
                    { color: noDobMode === 'live' ? palette.greenInk : palette.muted }
                  ]}
                >
                  {noDobMode === 'live' ? 'INSTANT' : 'ON DEVICE'}
                </Text>
              </View>
            </View>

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

            <View style={s.recentHeader}>
              <Text style={[s.fieldLabel, { color: palette.faint }]}>DATE OF BIRTH (DD/MM/YYYY)</Text>
              {savedDob || dobInput ? (
                <Pressable accessibilityRole="button" onPress={() => void handleClearDob()}>
                  <Text style={[s.clearText, { color: palette.accentStrong }]}>Clear DOB</Text>
                </Pressable>
              ) : null}
            </View>
            <View style={s.row}>
              <TextInput
                accessibilityLabel="Date of Birth"
                placeholder="DD/MM/YYYY"
                placeholderTextColor={palette.faint}
                keyboardType="number-pad"
                maxLength={10}
                value={dobInput}
                onChangeText={handleDobChange}
                editable={!busy}
                returnKeyType="done"
                style={[
                  s.input,
                  s.half,
                  { backgroundColor: palette.panel, borderColor: palette.line, color: palette.text }
                ]}
              />
              <Action
                label={savedDob && savedDob === dobInput ? 'Saved' : 'Save DOB'}
                secondary
                theme={theme}
                disabled={busy || !dobInput.trim() || (savedDob !== '' && savedDob === dobInput)}
                onPress={() => void handleSaveDob()}
              />
            </View>
            {dobError ? (
              <Text accessibilityLiveRegion="polite" style={[s.errorText, { color: palette.danger }]}>
                {dobError}
              </Text>
            ) : dobNotice ? (
              <Text accessibilityLiveRegion="polite" style={[s.tipText, { color: palette.greenInk }]}>
                {dobNotice}
              </Text>
            ) : (
              <Text style={[s.tipText, { color: palette.faint }]}>
                Stored securely on this device only so you don&apos;t have to re-type it every time.
              </Text>
            )}

            {noDobMode === 'live' ? (
              <>
                <Action
                  label={busy ? 'Checking Result…' : 'Check Instant Result'}
                  theme={theme}
                  onPress={() => void checkWithoutDob()}
                  disabled={busy}
                />

                {busy && <ActivityIndicator color={palette.accent} style={s.spinner} />}

                {noDobError ? (
                  <View style={[s.errorBox, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
                    <Text accessibilityLiveRegion="polite" style={[s.errorText, { color: palette.danger }]}>
                      {noDobError}
                    </Text>
                  </View>
                ) : null}
              </>
            ) : null}
          </View>

          <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <View style={s.cardHeaderRow}>
              <Text style={[s.cardTitle, { color: palette.text }]}>AKTU Result Portal</Text>
              <View style={[s.badge, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
                <Text style={[s.badgeText, { color: palette.muted }]}>OFFICIAL</Text>
              </View>
            </View>

            <Text style={[s.muted, { color: palette.muted }]}>
              Opens AKTU&apos;s official OneView portal directly inside the app. Complete the captcha there to view and
              print your official marksheet.
            </Text>

            {savedRollValid || displayDob ? (
              <View style={[s.rollPill, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
                {savedRollValid ? (
                  <>
                    <Text style={[s.rollLabel, { color: palette.faint }]}>ROLL NUMBER</Text>
                    <Text selectable style={[s.rollValue, { color: palette.text }]}>
                      {rollInput}
                    </Text>
                  </>
                ) : null}
                {displayDob ? (
                  <>
                    <Text style={[s.rollLabel, { color: palette.faint, marginTop: savedRollValid ? 6 : 0 }]}>
                      DATE OF BIRTH
                    </Text>
                    <Text selectable style={[s.rollValue, { color: palette.text }]}>
                      {displayDob}
                    </Text>
                  </>
                ) : null}
              </View>
            ) : null}

            <Action
              label={portalOpening ? 'Opening AKTU Portal…' : 'Open AKTU Result Portal'}
              theme={theme}
              disabled={portalOpening}
              onPress={() => void openPortalUrl(OFFICIAL_ONEVIEW_URL)}
            />

            <View style={s.row}>
              <View style={s.half}>
                <Action
                  label="Try ERP Portal"
                  secondary
                  theme={theme}
                  disabled={portalOpening}
                  onPress={() => void openPortalUrl(OFFICIAL_ERP_URL)}
                />
              </View>
              <View style={s.half}>
                <Action
                  label="Open in Browser"
                  secondary
                  theme={theme}
                  onPress={() => void openPortalUrl(OFFICIAL_ONEVIEW_URL, true)}
                />
              </View>
            </View>

            {portalError ? (
              <Text accessibilityLiveRegion="polite" style={[s.errorText, { color: palette.danger }]}>
                {portalError}
              </Text>
            ) : null}

            <Text style={[s.tipText, { color: palette.faint }]}>
              Tip: Once your marksheet opens, tap &quot;Print One View&quot; on AKTU&apos;s page to save it as a PDF.
            </Text>
          </View>
        </ScrollView>
      )}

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
          void openPortalUrl(OFFICIAL_ONEVIEW_URL);
        }}
      />

      <PortalWebViewModal
        visible={portalModalOpen}
        theme={theme}
        initialUrl={portalUrl}
        rollNo={activeRollNo}
        dob={displayDob}
        onClose={() => setPortalModalOpen(false)}
        onOpenExternal={(targetUrl) => {
          setPortalModalOpen(false);
          void openPortalUrl(targetUrl, true);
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
    paddingBottom: 12,
    borderBottomWidth: 1
  },
  grow: { flex: 1, minWidth: 0 },
  brand: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  title: { fontSize: 22, fontWeight: '800', marginTop: 2 },
  subtitle: { fontSize: 13.5, lineHeight: 20 },
  body: { padding: 20, gap: 14, paddingBottom: 40 },
  detailBody: { padding: 18, gap: 14, paddingBottom: 28 },
  card: { borderWidth: 1, borderRadius: 22, padding: 18, gap: 12 },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  cardTitle: { fontSize: 16.5, fontWeight: '800', flexShrink: 1 },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4
  },
  badgeText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.7 },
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
  rollPill: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 9,
    gap: 2
  },
  rollLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  rollValue: { fontSize: 15, fontWeight: '800', letterSpacing: 0.6 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  half: { flex: 1 },
  spinner: { marginTop: 4 },
  errorBox: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  errorText: { fontSize: 13, fontWeight: '600', lineHeight: 19 },
  muted: { fontSize: 13.5, lineHeight: 20 },
  tipText: { fontSize: 12, lineHeight: 17, fontWeight: '500' },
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
