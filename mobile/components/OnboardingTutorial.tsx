import React, { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import Action from './Action';
import { BackIcon } from './StudyArtwork';
import { Text } from './Typography';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';

export type TutorialTargetId =
  | 'official-bell'
  | 'dev-bell'
  | 'theme-switch'
  | 'search-bar'
  | 'browse-library'
  | 'tools-about'
  | 'profile-tab';

export interface TutorialRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type TutorialStep = {
  target: TutorialTargetId;
  kicker: string;
  title: string;
  body: string;
};

const STEPS: readonly TutorialStep[] = [
  {
    target: 'official-bell',
    kicker: '1 / 7 · OFFICIAL ALERTS',
    title: 'Official AKTU Notifications',
    body: 'Live exam datesheets, results, and circular PDFs directly from aktu.ac.in appear here. A red dot means unread notices.'
  },
  {
    target: 'dev-bell',
    kicker: '2 / 7 · DEVELOPER BELL',
    title: 'Developer Updates & Chimes',
    body: 'Direct announcements from Ansh & Aditya — like newly added notes (3rd Year is live!) and app updates with a soft alert chime.'
  },
  {
    target: 'theme-switch',
    kicker: '3 / 7 · APPEARANCE',
    title: 'Light & AMOLED Dark Mode',
    body: 'Switch anytime between crisp daylight mode and true #000000 AMOLED Dark right from the top bar.'
  },
  {
    target: 'search-bar',
    kicker: '4 / 7 · QUICK SEARCH',
    title: 'Instant Universal Search',
    body: 'Search subject codes, "one shot", "handwritten", or PYQs. Tip: double-tap Browse in the bottom bar to jump straight into search.'
  },
  {
    target: 'browse-library',
    kicker: '5 / 7 · BROWSE NOTES',
    title: 'By Subject or by Educator',
    body: 'Open Notes by Subject to get Unit 1→5 PDFs from all educators in one place, or pick your preferred educator directly.'
  },
  {
    target: 'tools-about',
    kicker: '6 / 7 · TOOLS & ABOUT',
    title: 'Result, SGPA, About & DMCA',
    body: 'Open AKTU OneView Results, calculate SGPA/CGPA offline, or check About, Play Protect safety, and DMCA details.'
  },
  {
    target: 'profile-tab',
    kicker: '7 / 7 · PROFILE',
    title: 'Personalize Year & Electives',
    body: 'Set your Year, Branch, Semester, and Electives in Profile to customize Home and manage your offline PDFs.'
  }
];

const SPOT_PAD = 6;
const CARD_MAX_WIDTH = 340;
const ARROW_AREA_HEIGHT = 48;

export default function OnboardingTutorial({
  visible,
  theme,
  onDone,
  measureTarget
}: {
  visible: boolean;
  theme: ThemeMode;
  onDone: () => void;
  measureTarget?: (id: TutorialTargetId) => Promise<TutorialRect | null>;
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TutorialRect | null>(null);
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const palette = getTheme(theme);
  const animOpacity = useRef(new Animated.Value(0)).current;
  const animScale = useRef(new Animated.Value(0.96)).current;
  const measureRef = useRef(measureTarget);
  measureRef.current = measureTarget;

  useEffect(() => {
    if (visible) setStepIndex(0);
  }, [visible]);

  const current = STEPS[stepIndex];
  const isLast = stepIndex === STEPS.length - 1;

  useEffect(() => {
    if (!visible) return;
    let active = true;
    animOpacity.setValue(0);
    animScale.setValue(0.96);

    const runMeasure = async () => {
      const measured = measureRef.current ? await measureRef.current(current.target).catch(() => null) : null;
      if (!active) return;
      setTargetRect(measured && measured.width > 0 && measured.height > 0 ? measured : null);
      Animated.parallel([
        Animated.timing(animOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.spring(animScale, { toValue: 1, tension: 110, friction: 12, useNativeDriver: true })
      ]).start();
    };

    void runMeasure();
    return () => {
      active = false;
    };
  }, [visible, stepIndex, current.target, animOpacity, animScale]);

  if (!visible) return null;

  const spotLeft = targetRect ? Math.max(6, targetRect.x - SPOT_PAD) : 0;
  const spotTop = targetRect ? Math.max(6, targetRect.y - SPOT_PAD) : 0;
  const spotRight = targetRect ? Math.min(winWidth - 6, targetRect.x + targetRect.width + SPOT_PAD) : 0;
  const spotBottom = targetRect ? Math.min(winHeight - 6, targetRect.y + targetRect.height + SPOT_PAD) : 0;
  const spotWidth = Math.max(0, spotRight - spotLeft);
  const spotHeight = Math.max(0, spotBottom - spotTop);
  const hasSpot = Boolean(targetRect && spotWidth > 0 && spotHeight > 0);

  const cardWidth = Math.min(CARD_MAX_WIDTH, winWidth - 32);
  const targetCenterX = hasSpot ? spotLeft + spotWidth / 2 : winWidth / 2;
  const targetCenterY = hasSpot ? spotTop + spotHeight / 2 : winHeight / 2;
  const placeBelow = !hasSpot || targetCenterY < winHeight * 0.46;

  const cardLeft = Math.max(16, Math.min(winWidth - cardWidth - 16, targetCenterX - cardWidth / 2));
  const cardTop = !hasSpot
    ? Math.max(insets.top + 32, winHeight * 0.28)
    : placeBelow
      ? Math.min(winHeight - insets.bottom - 240, spotBottom + ARROW_AREA_HEIGHT)
      : Math.max(insets.top + 16, spotTop - ARROW_AREA_HEIGHT - 210);

  const scrimColor = theme === 'dark' ? 'rgba(0, 0, 0, 0.72)' : 'rgba(15, 17, 21, 0.56)';
  const arrowStartX = Math.max(24, Math.min(winWidth - 24, cardLeft + cardWidth * 0.5));
  const arrowEndX = Math.max(24, Math.min(winWidth - 24, targetCenterX));
  const arrowYStart = placeBelow ? cardTop - 2 : cardTop + 206;
  const arrowYEnd = placeBelow ? spotBottom + 8 : spotTop - 8;
  const arrowCtrlX = (arrowStartX + arrowEndX) / 2 + (arrowEndX >= arrowStartX ? -24 : 24);
  const arrowCtrlY = (arrowYStart + arrowYEnd) / 2;

  const headSize = 7;
  const dx = arrowEndX - arrowCtrlX;
  const dy = arrowYEnd - arrowCtrlY;
  const len = Math.max(1, Math.hypot(dx, dy));
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const wing1X = arrowEndX - ux * headSize * 1.4 + px * headSize;
  const wing1Y = arrowYEnd - uy * headSize * 1.4 + py * headSize;
  const wing2X = arrowEndX - ux * headSize * 1.4 - px * headSize;
  const wing2Y = arrowYEnd - uy * headSize * 1.4 - py * headSize;

  return (
    <Modal visible={visible} animationType="fade" transparent statusBarTranslucent onRequestClose={onDone}>
      <View style={s.root}>
        <BlurView
          intensity={24}
          tint={theme === 'dark' ? 'dark' : 'light'}
          blurMethod="dimezisBlurViewSdk31Plus"
          style={StyleSheet.absoluteFill}
        />

        {hasSpot ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip tutorial"
              onPress={onDone}
              style={[s.scrimPiece, { top: 0, left: 0, right: 0, height: spotTop, backgroundColor: scrimColor }]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip tutorial"
              onPress={onDone}
              style={[
                s.scrimPiece,
                { top: spotTop, left: 0, width: spotLeft, height: spotHeight, backgroundColor: scrimColor }
              ]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip tutorial"
              onPress={onDone}
              style={[
                s.scrimPiece,
                {
                  top: spotTop,
                  left: spotRight,
                  right: 0,
                  height: spotHeight,
                  backgroundColor: scrimColor
                }
              ]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip tutorial"
              onPress={onDone}
              style={[
                s.scrimPiece,
                { top: spotBottom, left: 0, right: 0, bottom: 0, backgroundColor: scrimColor }
              ]}
            />
            <View
              pointerEvents="none"
              style={[
                s.focusRing,
                {
                  top: spotTop,
                  left: spotLeft,
                  width: spotWidth,
                  height: spotHeight,
                  borderColor: palette.accentStrong
                }
              ]}
            />
          </>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Skip tutorial"
            onPress={onDone}
            style={[StyleSheet.absoluteFill, { backgroundColor: scrimColor }]}
          />
        )}

        {hasSpot && Math.abs(arrowYEnd - arrowYStart) > 12 && (
          <Svg pointerEvents="none" width={winWidth} height={winHeight} style={StyleSheet.absoluteFill}>
            <Path
              d={`M ${arrowStartX} ${arrowYStart} Q ${arrowCtrlX} ${arrowCtrlY} ${arrowEndX} ${arrowYEnd}`}
              fill="none"
              stroke={palette.accentStrong}
              strokeWidth={2.5}
              strokeLinecap="round"
            />
            <Path
              d={`M ${wing1X} ${wing1Y} L ${arrowEndX} ${arrowYEnd} L ${wing2X} ${wing2Y}`}
              fill="none"
              stroke={palette.accentStrong}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        )}

        <Animated.View
          style={[
            s.bubbleCard,
            hasSpot
              ? { top: cardTop, left: cardLeft, width: cardWidth }
              : { alignSelf: 'center', marginTop: cardTop, width: cardWidth },
            {
              backgroundColor: palette.card,
              borderColor: palette.line,
              opacity: animOpacity,
              transform: [{ scale: animScale }]
            }
          ]}
        >
          <View style={s.topRow}>
            <Text style={[s.kicker, { color: palette.accentStrong }]}>{current.kicker}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip tutorial"
              hitSlop={8}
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
                key={item.kicker}
                accessibilityRole="button"
                accessibilityLabel={`Go to step ${idx + 1}`}
                onPress={() => setStepIndex(idx)}
                style={[
                  s.progressSeg,
                  {
                    backgroundColor: idx <= stepIndex ? palette.accentStrong : palette.cardAlt
                  }
                ]}
              />
            ))}
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={s.scrollMax} contentContainerStyle={s.scrollBody}>
            <Text style={[s.title, { color: palette.text }]}>{current.title}</Text>
            <Text style={[s.body, { color: palette.muted }]}>{current.body}</Text>
          </ScrollView>

          <View style={s.footerRow}>
            <Text style={[s.tapHint, { color: palette.faint }]}>Tap outside to skip</Text>
            <View style={s.navBtns}>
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
                <BackIcon color={palette.text} size={17} />
              </Pressable>
              <Action
                label={isLast ? 'Done' : 'Next'}
                theme={theme}
                onPress={() => {
                  if (isLast) onDone();
                  else setStepIndex((prev) => Math.min(STEPS.length - 1, prev + 1));
                }}
              />
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1
  },
  scrimPiece: {
    position: 'absolute'
  },
  focusRing: {
    position: 'absolute',
    borderWidth: 2,
    borderRadius: 15
  },
  bubbleCard: {
    position: 'absolute',
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
    gap: 10,
    elevation: 14,
    shadowColor: '#000000',
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 }
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  kicker: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8
  },
  skipBtn: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 9,
    borderWidth: 1
  },
  skipText: {
    fontSize: 12,
    fontWeight: '700'
  },
  progressTrack: {
    flexDirection: 'row',
    gap: 4
  },
  progressSeg: {
    flex: 1,
    height: 3.5,
    borderRadius: 99
  },
  scrollMax: {
    maxHeight: 110
  },
  scrollBody: {
    gap: 4
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    lineHeight: 22
  },
  body: {
    fontSize: 12.5,
    lineHeight: 18
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginTop: 2
  },
  tapHint: {
    fontSize: 11,
    fontWeight: '600'
  },
  navBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
