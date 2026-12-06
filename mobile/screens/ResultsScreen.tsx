import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, TextInput } from '../components/Typography';
import Action from '../components/Action';
import { ApiError, fetchAktuResult, fetchResultsStatus } from '../services/api';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';
import type { AktuResult } from '../services/types';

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
  const [rollNumber, setRollNumber] = useState(initialRollNumber);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [underConstruction, setUnderConstruction] = useState(true);
  const [result, setResult] = useState<AktuResult | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!online) return;
    const controller = new AbortController();
    fetchResultsStatus(controller.signal)
      .then((status) => {
        setUnderConstruction(status.underConstruction);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [online]);

  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => {
      listener.remove();
      controllerRef.current?.abort();
    };
  }, [onClose]);

  async function checkResult() {
    const cleaned = rollNumber.trim();
    if (!/^\d{8,15}$/.test(cleaned)) {
      setNotice('Enter a valid 8–15 digit AKTU roll number.');
      return;
    }
    if (!online) {
      setNotice('Connect to the internet to check AKTU results.');
      return;
    }
    if (busy) return;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusy(true);
    setNotice('');
    setResult(null);
    try {
      const data = await fetchAktuResult(cleaned, controller.signal);
      setUnderConstruction(false);
      setResult(data);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.underConstruction || error.status === 503) setUnderConstruction(true);
        setNotice(error.message);
      } else {
        setNotice('Could not check results right now. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={[s.root, { backgroundColor: palette.panel }]}>
      <View style={s.header}>
        <Action label="← Back" onPress={onClose} secondary theme={theme} disabled={busy} />
        <View style={s.grow}>
          <Text style={[s.brand, { color: palette.accentStrong }]}>AKTU RESULTS</Text>
          <Text style={[s.title, { color: palette.text }]}>Check AKTU Results</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        {underConstruction && (
          <View style={[s.statusBanner, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
            <Text style={[s.badge, { color: palette.bannerText }]}>ADDING SOON · UNDER CONSTRUCTION</Text>
            <Text style={[s.cardTitle, { color: palette.text }]}>Roll-number lookup without Date of Birth</Text>
            <Text style={[s.muted, { color: palette.muted }]}>
              This feature is under construction. Once the backend results endpoint goes live, checking results here will start working automatically with no app update needed.
            </Text>
          </View>
        )}

        <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
          <Text style={[s.fieldLabel, { color: palette.faint }]}>AKTU ROLL NUMBER (NO DATE OF BIRTH NEEDED)</Text>
          <TextInput
            accessibilityLabel="AKTU Roll Number"
            placeholder="e.g. 2200560100001"
            placeholderTextColor={palette.faint}
            keyboardType="number-pad"
            maxLength={15}
            value={rollNumber}
            onChangeText={setRollNumber}
            editable={!busy}
            returnKeyType="search"
            onSubmitEditing={() => void checkResult()}
            style={[s.input, { backgroundColor: palette.panel, borderColor: palette.line, color: palette.text }]}
          />
          <Action
            label={busy ? 'Checking…' : 'Check Result'}
            theme={theme}
            onPress={() => void checkResult()}
            disabled={busy}
          />
          {busy && <ActivityIndicator color={palette.accent} style={s.spinner} />}
          {notice ? (
            <Text accessibilityLiveRegion="polite" style={[s.notice, { color: palette.bannerText }]}>
              {notice}
            </Text>
          ) : null}
        </View>

        {result && (
          <View style={s.resultsWrap}>
            <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
              <Text style={[s.badge, { color: palette.greenInk }]}>RESULT</Text>
              <Text style={[s.cardTitle, { color: palette.text }]}>
                {result.studentName || `Roll No. ${result.rollNumber}`}
              </Text>
              <Text style={[s.muted, { color: palette.muted }]}>
                {[result.rollNumber, result.course, result.branch].filter(Boolean).join(' · ')}
              </Text>
              {result.college ? <Text style={[s.muted, { color: palette.muted }]}>{result.college}</Text> : null}
            </View>

            {result.semesters.map((sem, idx) => (
              <View
                key={`${sem.semester}-${idx}`}
                style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}
              >
                <Text style={[s.cardTitle, { color: palette.text }]}>Semester {sem.semester}</Text>
                <Text style={[s.muted, { color: palette.muted }]}>
                  {[
                    sem.sgpa !== undefined ? `SGPA: ${sem.sgpa}` : null,
                    sem.result ? `Status: ${sem.result}` : null,
                    sem.marks ? `Marks: ${sem.marks}` : null
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingHorizontal: 20, paddingTop: 14, paddingBottom: 10 },
  grow: { flex: 1, minWidth: 0 },
  brand: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  title: { fontSize: 22, fontWeight: '800', marginTop: 2 },
  body: { padding: 20, gap: 14, paddingBottom: 40 },
  statusBanner: { borderRadius: 20, padding: 18, gap: 8, borderWidth: 1 },
  badge: { alignSelf: 'flex-start', fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  card: { borderWidth: 1, borderRadius: 22, padding: 18, gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  fieldLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  input: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 13, paddingVertical: 12, fontSize: 15 },
  muted: { lineHeight: 20, fontSize: 13 },
  notice: { lineHeight: 20, marginTop: 4, fontSize: 13, fontWeight: '600' },
  spinner: { marginTop: 6 },
  resultsWrap: { gap: 12 }
});
