import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Action from './Action';
import { BrandMark } from './BrandMark';
import { BellIcon, CalculatorIcon, CalendarIcon, DownloadIcon, MoonIcon, ShieldCheckIcon } from './StudyArtwork';
import { Text } from './Typography';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';

type TutorialStep = {
  kicker: string;
  title: string;
  body: string;
  highlight: string;
  badge: string;
};

const STEPS: readonly TutorialStep[] = [
  {
    kicker: 'STEP 1 OF 6 · TOP BAR',
    title: 'Namaste! Meet your quick top bar',
    body: 'Right below your greeting, you have quick access to Official AKTU notifications, About, and an instant Light / AMOLED Black Dark Mode switch.',
    highlight: 'Official AKTU notifications come directly from the bell button at the top.',
    badge: 'Top Controls'
  },
  {
    kicker: 'STEP 2 OF 6 · OFFICIAL CIRCULARS',
    title: 'Official AKTU Notifications',
    body: 'Tap "Official AKTU" (top bell or the Announcements card on Home) to read live exam schedules, result circulars, and general notices from aktu.ac.in.',
    highlight: 'Filter circulars by All, Exams, Results, or General anytime.',
    badge: 'aktu.ac.in'
  },
  {
    kicker: 'STEP 3 OF 6 · NOTES & PYQS',
    title: 'Unit 1→5 Notes & Latest PYQs',
    body: 'Browse by Notes, Handwritten, AKTU PYQs, or Syllabus. Notes are ordered cleanly from Unit 1 to Unit 5, and PYQs start from the latest exam year down to the oldest.',
    highlight: 'Pick an educator like Multi Atoms, Core Concepts, or Bitwise Learning.',
    badge: 'Ordered cleanly'
  },
  {
    kicker: 'STEP 4 OF 6 · SEARCH & OFFLINE',
    title: 'Instant Search & Private Downloads',
    body: 'Search subject codes (like BCS501), "one shot", or "DBMS PYQ" from Home or Browse. Download PDFs inside the app to read offline with saved pages & bookmarks.',
    highlight: 'Unit 1 notes are free in Guest mode — sign in to unlock Unit 2+ and downloads.',
    badge: 'Offline ready'
  },
  {
    kicker: 'STEP 5 OF 6 · AKTU TOOLS',
    title: 'Result Portal, SGPA & Resources',
    body: 'At the bottom of Home, check Official AKTU Announcements, open the official OneView Result portal, calculate SGPA/CGPA offline, or jump to ERP & Admit Cards.',
    highlight: 'Compact quick-access cards keep everything one tap away.',
    badge: 'Tools & Result'
  },
  {
    kicker: 'STEP 6 OF 6 · PROFILE & SAFETY',
    title: 'Personalize & Verify App Safety',
    body: 'Set your Year, Branch, and Semester in Profile to customize "Relevant for You". You can also read our Google Play Protect guide, 0/58 VirusTotal report, and SHA-256 verification.',
    highlight: 'Zero sensitive permissions, zero ads, and 100% open source.',
    badge: 'Verified safe'
  }
];

export default function OnboardingTutorial({
  visible,
  theme,
  onDone,
  onToggleTheme
}: {
  visible: boolean;
  theme: ThemeMode;
  onDone: () => void;
  onToggleTheme?: (mode: ThemeMode) => void;
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const palette = getTheme(theme);

  useEffect(() => {
    if (visible) setStepIndex(0);
  }, [visible]);

  const step = STEPS[stepIndex];
  const isLast = stepIndex === STEPS.length - 1;

  const renderStepVisual = () => {
    if (stepIndex === 0) {
      return (
        <View style={[s.previewBox, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
          <View style={s.previewRow}>
            <BrandMark size={30} theme={theme} />
            <Text style={[s.previewTitle, { color: palette.text }]}>Namaste, Student</Text>
          </View>
          <View style={s.previewStrip}>
            <View style={[s.previewPill, { backgroundColor: palette.card, borderColor: palette.bannerBorder }]}>
              <BellIcon color={palette.accentStrong} size={15} />
              <Text style={[s.previewPillText, { color: palette.text }]}>Official AKTU</Text>
            </View>
            <View style={[s.previewPill, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
              <Text style={[s.previewPillText, { color: palette.text }]}>About</Text>
            </View>
            {onToggleTheme ? (
              <View style={[s.themeSwitch, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
                {(['light', 'dark'] as const).map((mode) => {
                  const active = theme === mode;
                  return (
                    <Pressable
                      key={mode}
                      accessibilityRole="button"
                      onPress={() => onToggleTheme(mode)}
                      style={[s.themeSwitchBtn, active && { backgroundColor: palette.ink }]}
                    >
                      <Text style={[s.themeSwitchText, { color: active ? palette.inkText : palette.muted }]}>
                        {mode === 'light' ? 'Light' : 'Dark'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <View style={[s.previewPill, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
                <MoonIcon color={palette.text} size={14} />
                <Text style={[s.previewPillText, { color: palette.text }]}>Light / Dark</Text>
              </View>
            )}
          </View>
        </View>
      );
    }

    const iconMap = [
      <BellIcon key="1" color={palette.accentStrong} size={24} />,
      <BellIcon key="2" color={palette.accentStrong} size={24} />,
      <CalendarIcon key="3" color={palette.blue} size={24} />,
      <DownloadIcon key="4" color={palette.greenInk} size={24} />,
      <CalculatorIcon key="5" color={palette.accentStrong} size={24} />,
      <ShieldCheckIcon key="6" color={palette.greenInk} size={24} />
    ];

    return (
      <View style={[s.previewBox, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
        <View style={s.previewRow}>
          <View style={[s.iconTile, { backgroundColor: palette.cardAlt }]}>{iconMap[stepIndex]}</View>
          <View style={s.grow}>
            <Text style={[s.previewTitle, { color: palette.text }]}>{step.badge}</Text>
            <Text style={[s.previewSub, { color: palette.muted }]}>{step.highlight}</Text>
          </View>
        </View>
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onDone}>
      <SafeAreaView style={[s.backdrop, { backgroundColor: palette.overlay }]}>
        <View style={[s.sheet, { backgroundColor: palette.card, borderColor: palette.line }]}>
          <View style={s.topRow}>
            <View style={s.brandInline}>
              <BrandMark size={30} theme={theme} />
              <Text style={[s.kicker, { color: palette.accentStrong }]}>{step.kicker}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip tutorial"
              onPress={onDone}
              style={({ pressed }) => [
                s.skipBtn,
                { backgroundColor: palette.cardAlt, borderColor: palette.line },
                pressed && { opacity: 0.75 }
              ]}
            >
              <Text style={[s.skipText, { color: palette.text }]}>Skip</Text>
            </Pressable>
          </View>

          <View style={s.dotsRow}>
            {STEPS.map((item, idx) => (
              <Pressable
                key={item.kicker}
                accessibilityRole="button"
                accessibilityLabel={`Go to step ${idx + 1}`}
                onPress={() => setStepIndex(idx)}
                style={[
                  s.dot,
                  {
                    backgroundColor: idx === stepIndex ? palette.accentStrong : palette.cardAlt,
                    width: idx === stepIndex ? 24 : 8
                  }
                ]}
              />
            ))}
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scrollBody}>
            <Text style={[s.title, { color: palette.text }]}>{step.title}</Text>
            <Text style={[s.body, { color: palette.muted }]}>{step.body}</Text>
            {renderStepVisual()}
            {stepIndex === 0 && (
              <View style={[s.tipBox, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
                <Text style={[s.tipText, { color: palette.bannerText }]}>
                  {step.highlight}
                </Text>
              </View>
            )}
          </ScrollView>

          <View style={s.footerRow}>
            <Action
              label="Back"
              secondary
              theme={theme}
              disabled={stepIndex === 0}
              onPress={() => setStepIndex((prev) => Math.max(0, prev - 1))}
            />
            <Action
              label={isLast ? 'Start studying →' : 'Next →'}
              theme={theme}
              onPress={() => {
                if (isLast) onDone();
                else setStepIndex((prev) => Math.min(STEPS.length - 1, prev + 1));
              }}
            />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 20
  },
  sheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '88%',
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: 26,
    padding: 20,
    gap: 14
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  brandInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0
  },
  kicker: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.9,
    flexShrink: 1
  },
  skipBtn: {
    minHeight: 38,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  skipText: {
    fontSize: 13,
    fontWeight: '800'
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  dot: {
    height: 8,
    borderRadius: 99
  },
  scrollBody: {
    gap: 12
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 28
  },
  body: {
    fontSize: 14.5,
    lineHeight: 22
  },
  previewBox: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    gap: 10
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  previewStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8
  },
  previewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7
  },
  previewPillText: {
    fontSize: 12,
    fontWeight: '700'
  },
  themeSwitch: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 10,
    padding: 2,
    gap: 2
  },
  themeSwitchBtn: {
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5
  },
  themeSwitchText: {
    fontSize: 11.5,
    fontWeight: '700'
  },
  iconTile: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center'
  },
  grow: {
    flex: 1,
    minWidth: 0
  },
  previewTitle: {
    fontSize: 14.5,
    fontWeight: '800'
  },
  previewSub: {
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 2
  },
  tipBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12
  },
  tipText: {
    fontSize: 12.5,
    fontWeight: '700',
    lineHeight: 18
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingTop: 2
  }
});
