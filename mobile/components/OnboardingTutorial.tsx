import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Action from './Action';
import { BrandMark } from './BrandMark';
import {
  BackIcon,
  BellIcon,
  BookOpenIcon,
  CalculatorIcon,
  DownloadIcon,
  DownloadedIcon,
  SearchIcon,
  ShieldCheckIcon
} from './StudyArtwork';
import { Text } from './Typography';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';

type TutorialStep = {
  step: string;
  title: string;
  body: string;
};

const STEPS: readonly TutorialStep[] = [
  {
    step: '1 / 5 · TOP BAR',
    title: 'Notifications, About & Theme',
    body: 'Official AKTU notices come from the bell right below your greeting (red dot = unread). Next to it are About and the Light / AMOLED Dark toggle.'
  },
  {
    step: '2 / 5 · BROWSE',
    title: 'Browse by Subject or Educator',
    body: 'Open Notes or Browse to view notes by Subject (all educators combined, Unit 1→5) or filter by educator. PYQs are ordered latest year first.'
  },
  {
    step: '3 / 5 · READ & SAVE',
    title: 'Search, Read & Save Offline',
    body: 'Search subject codes, "one shot", or "PYQ". Tap any note to open the PDF reader, or tap Download to save it privately in Library for offline use.'
  },
  {
    step: '4 / 5 · TOOLS',
    title: 'Announcements, Result & SGPA',
    body: 'At the bottom of Home, check live Official AKTU circulars, open the official OneView Result portal, or calculate SGPA & CGPA offline.'
  },
  {
    step: '5 / 5 · PROFILE',
    title: 'Customize Electives & Verify Safety',
    body: 'Pick your Year, Branch, Semester, and Electives in Profile to personalize Home. You can also inspect Play Protect info & 0/58 VirusTotal verification.'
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

  const current = STEPS[stepIndex];
  const isLast = stepIndex === STEPS.length - 1;

  const renderVisual = () => {
    if (stepIndex === 0) {
      return (
        <View style={[s.canvas, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
          <View style={s.rowCenter}>
            <BrandMark size={28} theme={theme} />
            <Text style={[s.mockHeading, { color: palette.text }]}>Namaste, Guest</Text>
          </View>
          <View style={s.rowWrap}>
            <View style={[s.pill, { backgroundColor: palette.card, borderColor: '#EF4444' }]}>
              <View style={s.bellWrap}>
                <BellIcon color={palette.text} size={14} />
                <View style={[s.redDot, { borderColor: palette.card }]} />
              </View>
              <Text style={[s.pillText, { color: palette.text }]}>Official AKTU</Text>
            </View>
            <View style={[s.pill, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
              <Text style={[s.pillText, { color: palette.text }]}>About</Text>
            </View>
            <View style={[s.switchBox, { backgroundColor: palette.card, borderColor: palette.lineSoft, marginLeft: 'auto' }]}>
              {(['light', 'dark'] as const).map((mode) => {
                const active = theme === mode;
                return (
                  <Pressable
                    key={mode}
                    accessibilityRole="button"
                    onPress={() => onToggleTheme?.(mode)}
                    style={[s.switchBtn, active && { backgroundColor: palette.ink }]}
                  >
                    <Text style={[s.switchText, { color: active ? palette.inkText : palette.muted }]}>
                      {mode === 'light' ? 'Light' : 'Dark'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      );
    }

    if (stepIndex === 1) {
      return (
        <View style={[s.canvas, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
          <View style={[s.miniCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <View style={[s.miniIcon, { backgroundColor: palette.cardAlt }]}>
              <BookOpenIcon color={palette.text} size={15} />
            </View>
            <View style={s.grow}>
              <Text style={[s.miniTitle, { color: palette.text }]}>Browse by Subject</Text>
              <Text style={[s.miniSub, { color: palette.muted }]}>All educators · Unit 1 → Unit 5</Text>
            </View>
            <Text style={[s.chev, { color: palette.faint }]}>›</Text>
          </View>
          <View style={s.rowWrap}>
            {['Multi Atoms', 'Core Concepts', 'PYQ 2025-26 → 21'].map((tag) => (
              <View key={tag} style={[s.tagChip, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
                <Text style={[s.tagText, { color: palette.muted }]}>{tag}</Text>
              </View>
            ))}
          </View>
        </View>
      );
    }

    if (stepIndex === 2) {
      return (
        <View style={[s.canvas, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
          <View style={[s.searchBarMock, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <SearchIcon color={palette.faint} size={14} />
            <Text style={[s.miniSub, { color: palette.faint, marginTop: 0 }]}>Search BCS501, one-shot, PYQs…</Text>
          </View>
          <View style={[s.miniCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <View style={s.grow}>
              <Text style={[s.miniTitle, { color: palette.text }]}>DBMS · Unit 1 · Multi Atoms</Text>
              <Text style={[s.miniSub, { color: palette.muted }]}>Sem 5 · 1.8 MB · 24 pages</Text>
            </View>
            <View style={[s.dlBtn, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
              <DownloadIcon color={palette.text} size={14} />
            </View>
            <View style={[s.dlBtn, { backgroundColor: 'rgba(22, 163, 74, 0.14)', borderColor: 'rgba(22, 163, 74, 0.35)' }]}>
              <DownloadedIcon color={palette.greenInk} size={14} />
            </View>
          </View>
        </View>
      );
    }

    if (stepIndex === 3) {
      return (
        <View style={[s.canvas, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
          {[
            { icon: <BellIcon color={palette.text} size={15} />, title: 'Official AKTU Announcements', sub: 'Live circulars · aktu.ac.in' },
            { icon: <Text style={[s.badgeCode, { color: palette.text }]}>RES</Text>, title: 'Check AKTU Result', sub: 'Official OneView portal' },
            { icon: <CalculatorIcon color={palette.text} size={15} />, title: 'Resources & SGPA Calculator', sub: 'SGPA/CGPA · ERP · Admit Card' }
          ].map((row) => (
            <View key={row.title} style={[s.miniCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
              <View style={[s.miniIcon, { backgroundColor: palette.cardAlt }]}>{row.icon}</View>
              <View style={s.grow}>
                <Text style={[s.miniTitle, { color: palette.text }]} numberOfLines={1}>{row.title}</Text>
                <Text style={[s.miniSub, { color: palette.muted }]} numberOfLines={1}>{row.sub}</Text>
              </View>
              <Text style={[s.chev, { color: palette.faint }]}>›</Text>
            </View>
          ))}
        </View>
      );
    }

    return (
      <View style={[s.canvas, { backgroundColor: palette.panel, borderColor: palette.lineSoft }]}>
        <View style={s.rowWrap}>
          {['3rd Year', 'CSE', 'BCS055 · MLT', 'BCS054 · OOSD'].map((chip, idx) => (
            <View
              key={chip}
              style={[
                s.tagChip,
                {
                  backgroundColor: idx === 0 ? palette.ink : palette.card,
                  borderColor: idx === 0 ? palette.ink : palette.lineSoft
                }
              ]}
            >
              <Text style={[s.tagText, { color: idx === 0 ? palette.inkText : palette.text }]}>{chip}</Text>
            </View>
          ))}
        </View>
        <View style={[s.miniCard, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
          <View style={[s.miniIcon, { backgroundColor: palette.cardAlt }]}>
            <ShieldCheckIcon color={palette.text} size={16} />
          </View>
          <View style={s.grow}>
            <Text style={[s.miniTitle, { color: palette.text }]}>Play Protect &amp; Verify App</Text>
            <Text style={[s.miniSub, { color: palette.muted }]}>0/58 VirusTotal · Zero permissions</Text>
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
            <Text style={[s.kicker, { color: palette.accentStrong }]}>{current.step}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip tutorial"
              hitSlop={6}
              onPress={onDone}
              style={({ pressed }) => [
                s.skipBtn,
                { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
                pressed && { opacity: 0.72 }
              ]}
            >
              <Text style={[s.skipText, { color: palette.text }]}>Skip</Text>
            </Pressable>
          </View>

          <View style={s.progressTrack}>
            {STEPS.map((item, idx) => (
              <Pressable
                key={item.step}
                accessibilityRole="button"
                accessibilityLabel={`Go to step ${idx + 1}`}
                onPress={() => setStepIndex(idx)}
                style={[
                  s.progressSeg,
                  {
                    backgroundColor:
                      idx <= stepIndex ? palette.accentStrong : palette.cardAlt
                  }
                ]}
              />
            ))}
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scrollBody}>
            <Text style={[s.title, { color: palette.text }]}>{current.title}</Text>
            <Text style={[s.body, { color: palette.muted }]}>{current.body}</Text>
            {renderVisual()}
          </ScrollView>

          <View style={s.footerRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous step"
              hitSlop={6}
              disabled={stepIndex === 0}
              onPress={() => setStepIndex((prev) => Math.max(0, prev - 1))}
              style={({ pressed }) => [
                s.backBtn,
                {
                  backgroundColor: palette.cardAlt,
                  borderColor: palette.lineSoft,
                  opacity: stepIndex === 0 ? 0.35 : 1
                },
                pressed && stepIndex > 0 && { opacity: 0.72 }
              ]}
            >
              <BackIcon color={palette.text} size={18} />
            </Pressable>
            <Action
              label={isLast ? 'Start studying' : 'Next'}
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
    maxWidth: 460,
    maxHeight: '86%',
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: 24,
    padding: 18,
    gap: 12
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  kicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8
  },
  skipBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1
  },
  skipText: {
    fontSize: 12.5,
    fontWeight: '700'
  },
  progressTrack: {
    flexDirection: 'row',
    gap: 5
  },
  progressSeg: {
    flex: 1,
    height: 4,
    borderRadius: 99
  },
  scrollBody: {
    gap: 10
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 26
  },
  body: {
    fontSize: 13.5,
    lineHeight: 20
  },
  canvas: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    gap: 8,
    marginTop: 2
  },
  rowCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6
  },
  mockHeading: {
    fontSize: 15,
    fontWeight: '800'
  },
  pill: {
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  pillText: {
    fontSize: 11.5,
    fontWeight: '700'
  },
  bellWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center'
  },
  redDot: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
    borderWidth: 1.5
  },
  switchBox: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 9,
    padding: 2,
    gap: 2
  },
  switchBtn: {
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  switchText: {
    fontSize: 11,
    fontWeight: '700'
  },
  miniCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 10
  },
  miniIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center'
  },
  badgeCode: {
    fontSize: 9.5,
    fontWeight: '800'
  },
  grow: {
    flex: 1,
    minWidth: 0
  },
  miniTitle: {
    fontSize: 12.5,
    fontWeight: '700'
  },
  miniSub: {
    fontSize: 11,
    marginTop: 1
  },
  chev: {
    fontSize: 16,
    fontWeight: '800'
  },
  tagChip: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5
  },
  tagText: {
    fontSize: 11,
    fontWeight: '700'
  },
  searchBarMock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  dlBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
