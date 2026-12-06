import React, { useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import Action from '../Action';
import { Text } from '../Typography';
import { OFFICIAL_ERP_URL, OFFICIAL_ONEVIEW_URL } from '../../services/result-api';
import { getTheme } from '../../services/theme';
import type { ThemeMode } from '../../services/theme';

export default function OfficialPortalModal({
  visible,
  theme,
  rollNo,
  noDobDown = false,
  onClose,
  onTryWithoutDob
}: {
  visible: boolean;
  theme: ThemeMode;
  rollNo: string;
  noDobDown?: boolean;
  onClose: () => void;
  onTryWithoutDob: () => void;
}) {
  const palette = getTheme(theme);
  const [activeUrl, setActiveUrl] = useState<string>(OFFICIAL_ONEVIEW_URL);
  const [notice, setNotice] = useState('');
  const [opening, setOpening] = useState(false);

  async function openInAppBrowser(url: string) {
    if (opening) return;
    setActiveUrl(url);
    setNotice('');
    setOpening(true);
    try {
      await WebBrowser.openBrowserAsync(url, {
        showTitle: true,
        enableDefaultShareMenuItem: true,
        toolbarColor: palette.panel,
        secondaryToolbarColor: palette.ink
      });
    } catch {
      setNotice('In-app browser failed to open. Try "Open in Browser" or "Try without DOB" below.');
    } finally {
      setOpening(false);
    }
  }

  async function openExternalBrowser(url: string) {
    setNotice('');
    try {
      await Linking.openURL(url);
    } catch {
      setNotice('Could not launch an external browser on this device.');
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[s.root, { backgroundColor: palette.panel }]}>
        <View style={[s.topBar, { borderBottomColor: palette.lineSoft }]}>
          <Action label="← Back" secondary theme={theme} onPress={onClose} />
          <View style={s.grow}>
            <Text style={[s.eyebrow, { color: palette.accentStrong }]}>OFFICIAL AKTU ONEVIEW</Text>
            <Text style={[s.title, { color: palette.text }]}>Official Result Portal</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={s.body}>
          <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <Text style={[s.cardTitle, { color: palette.text }]}>Opens right inside AKTU Notes</Text>
            <Text style={[s.copy, { color: palette.muted }]}>
              AKTU OneView requires solving Google reCAPTCHA and entering your Date of Birth directly on AKTU&apos;s site.
              AKTU Notes never reads, logs, or stores your DOB or captcha.
            </Text>
            {rollNo ? (
              <View style={[s.rollPill, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
                <Text style={[s.rollLabel, { color: palette.faint }]}>YOUR ROLL NUMBER</Text>
                <Text selectable style={[s.rollValue, { color: palette.text }]}>
                  {rollNo}
                </Text>
              </View>
            ) : null}

            <View style={s.steps}>
              <Text style={[s.stepText, { color: palette.text }]}>
                1. Enter Roll Number and tap Proceed (आगे बढ़े)
              </Text>
              <Text style={[s.stepText, { color: palette.text }]}>
                2. Enter DOB, verify &quot;I&apos;m not a robot&quot;, and tap SEARCH
              </Text>
            </View>

            <Action
              label={opening ? 'Opening AKTU OneView…' : 'Open AKTU OneView'}
              theme={theme}
              disabled={opening}
              onPress={() => void openInAppBrowser(OFFICIAL_ONEVIEW_URL)}
            />

            <View style={s.row}>
              <View style={s.half}>
                <Action
                  label="Try ERP version"
                  secondary
                  theme={theme}
                  disabled={opening}
                  onPress={() => void openInAppBrowser(OFFICIAL_ERP_URL)}
                />
              </View>
              <View style={s.half}>
                <Action
                  label="Open in Browser"
                  secondary
                  theme={theme}
                  onPress={() => void openExternalBrowser(activeUrl)}
                />
              </View>
            </View>
          </View>

          <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <Text style={[s.cardTitle, { color: palette.text }]}>Save as PDF straight from AKTU</Text>
            <Text style={[s.copy, { color: palette.muted }]}>
              Once your marksheet loads, tap AKTU&apos;s &quot;Print One View&quot; button (OVEngine.aspx) or use the
              browser menu → Share / Print → Save as PDF. Nothing touches our server.
            </Text>
          </View>

          {notice ? (
            <Text accessibilityLiveRegion="polite" style={[s.notice, { color: palette.danger }]}>
              {notice}
            </Text>
          ) : null}

          <View style={[s.fallbackCard, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
            <Text style={[s.cardTitle, { color: palette.text }]}>AKTU portal down or captcha stuck?</Text>
            <Text style={[s.copy, { color: palette.muted }]}>
              {noDobDown
                ? 'No-DOB lookup is currently down. Keep using the official portal above.'
                : 'Switch to the roll-number-only lookup instead.'}
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={noDobDown}
              onPress={() => {
                onClose();
                onTryWithoutDob();
              }}
              style={({ pressed }) => [
                s.fallbackBtn,
                { borderColor: palette.accent, backgroundColor: palette.card },
                noDobDown && { opacity: 0.45 },
                pressed && !noDobDown && { opacity: 0.8 }
              ]}
            >
              <Text style={[s.fallbackBtnText, { color: palette.accentStrong }]}>
                {noDobDown ? 'No-DOB unavailable right now' : 'Try without DOB'}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1
  },
  grow: { flex: 1, minWidth: 0 },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 20, fontWeight: '800', marginTop: 2 },
  body: { padding: 20, gap: 14, paddingBottom: 36 },
  card: { borderWidth: 1, borderRadius: 20, padding: 18, gap: 12 },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  copy: { fontSize: 13.5, lineHeight: 20 },
  rollPill: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
  rollLabel: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8 },
  rollValue: { fontSize: 16, fontWeight: '800', letterSpacing: 0.6 },
  steps: { gap: 6 },
  stepText: { fontSize: 13.5, fontWeight: '600', lineHeight: 19 },
  row: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
  notice: { fontSize: 13, fontWeight: '700', lineHeight: 19 },
  fallbackCard: { borderWidth: 1, borderRadius: 20, padding: 18, gap: 10 },
  fallbackBtn: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14
  },
  fallbackBtnText: { fontSize: 14, fontWeight: '800' }
});
