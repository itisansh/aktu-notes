import LoadingIndicator from './LoadingIndicator';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import Action from './Action';
import { Text } from './Typography';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';
import { measureTutorialView, nextTutorialFrame, sameTutorialRect } from '../services/tutorial-measure';
import { relativeTutorialRect, tutorialLayout, tutorialMaskPath, tutorialNavigation, tutorialRadius, TUTORIAL_STEPS } from '../services/tutorial-model';
import type { TutorialBridge, TutorialRect, TutorialTarget } from '../services/tutorial-model';

const PREPARE_TIMEOUT_MS = 3000;
const INITIAL_PENDING_DELAY_MS = 350;

type DisplayStep = {
  index: number;
  target: TutorialTarget;
  rect: TutorialRect;
};

export default function OnboardingTutorial({
  theme, onDone, bridge
}: {
  theme: ThemeMode;
  onDone: () => void;
  bridge: React.RefObject<TutorialBridge | null>;
}) {
  const [targets, setTargets] = useState<readonly TutorialTarget[] | null>(null);
  const [prepareFailed, setPrepareFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [layoutVersion, setLayoutVersion] = useState(0);
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const [display, setDisplay] = useState<DisplayStep | null>(null);
  const [measureFailed, setMeasureFailed] = useState(false);
  const [showInitialPending, setShowInitialPending] = useState(false);
  const { fontScale, width: windowWidth, height: windowHeight } = useWindowDimensions();
  const overlay = useRef<View | null>(null);
  const stepLocked = useRef(false);
  const finished = useRef(false);
  const insets = useSafeAreaInsets();
  const palette = getTheme(theme);
  const target = targets?.[index];
  const failed = prepareFailed || measureFailed;

  useEffect(() => {
    if (targets) return bridge.current?.onLayoutChange(() => setLayoutVersion(value => value + 1));
  }, [bridge, targets]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (display || failed) {
      setShowInitialPending(false);
      return;
    }
    const timer = setTimeout(() => setShowInitialPending(true), INITIAL_PENDING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [display, failed, attempt]);

  useEffect(() => {
    if (targets) return;
    const controller = new AbortController();
    const { signal } = controller;
    const prepare = async () => {
      setPrepareFailed(false);
      const deadline = Date.now() + PREPARE_TIMEOUT_MS;
      while (!bridge.current && !signal.aborted && Date.now() < deadline) {
        await nextTutorialFrame(signal);
      }
      if (signal.aborted) return;
      if (bridge.current) {
        setTargets(bridge.current.prepare());
      } else {
        setPrepareFailed(true);
      }
    };
    void prepare();
    return () => controller.abort();
  }, [bridge, targets, attempt]);

  useEffect(() => {
    if (!target || frame.width <= 0 || frame.height <= 0) return;
    const controller = new AbortController();
    const { signal } = controller;
    const resolve = async () => {
      const measured = await bridge.current?.measure(target, signal).catch(() => null);
      const origin = measured ? await measureTutorialView(overlay.current, signal) : null;
      if (signal.aborted) return;
      const next = measured && origin ? relativeTutorialRect(measured, origin) : null;
      if (next) {
        setMeasureFailed(false);
        setDisplay(prev =>
          prev && prev.index === index && prev.target === target && sameTutorialRect(prev.rect, next)
            ? prev
            : { index, target, rect: next }
        );
      } else {
        setMeasureFailed(true);
        setDisplay(null);
      }
    };
    void resolve();
    return () => controller.abort();
  }, [bridge, frame.width, frame.height, index, target, attempt, layoutVersion, windowWidth, windowHeight, fontScale, insets.top, insets.right, insets.bottom, insets.left]);

  useLayoutEffect(() => {
    if (display && display.index === index && !failed) {
      stepLocked.current = false;
    }
  }, [display, index, failed]);

  function navigate(action: 'next' | 'previous' | 'skip') {
    if (finished.current) return;
    const ready = Boolean(display && display.index === index && !failed);
    const destination = tutorialNavigation(index, targets?.length ?? 0, action, ready, stepLocked.current);
    if (destination === null) return;
    if (destination === 'finished') {
      finished.current = true;
      onDone();
      return;
    }
    stepLocked.current = true;
    setMeasureFailed(false);
    setIndex(destination);
  }

  const activeStep = display;
  const rect = activeStep ? activeStep.rect : null;
  const shownTarget = activeStep ? activeStep.target : target;
  const shownIndex = activeStep ? activeStep.index : index;
  const current = shownTarget ? TUTORIAL_STEPS[shownTarget] : null;
  const layout = tutorialLayout(frame, insets, rect);
  const { spot } = layout;
  const scrim = theme === 'dark' ? 'rgba(0,0,0,0.74)' : 'rgba(15,17,21,0.54)';
  const radius = spot && shownTarget ? tutorialRadius(shownTarget, spot) : 0;
  const finalStep = targets !== null && shownIndex === targets.length - 1;
  const title = failed ? 'Could not find this control' : current?.title ?? 'App walkthrough';
  const showCard = frame.width > 0 && frame.height > 0 && (Boolean(spot) || failed || showInitialPending);
  const spotBorderStyle = theme === 'dark'
    ? {
        borderTopColor: 'rgba(255, 255, 255, 0.34)',
        borderLeftColor: 'rgba(255, 255, 255, 0.20)',
        borderRightColor: 'rgba(255, 255, 255, 0.20)',
        borderBottomColor: 'rgba(255, 255, 255, 0.08)'
      }
    : {
        borderTopColor: 'rgba(255, 255, 255, 0.92)',
        borderLeftColor: 'rgba(255, 255, 255, 0.72)',
        borderRightColor: 'rgba(255, 255, 255, 0.72)',
        borderBottomColor: 'rgba(15, 17, 21, 0.22)'
      };
  const cardSurfaceStyle = {
    backgroundColor: palette.card,
    borderColor: theme === 'dark' ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 17, 21, 0.09)',
    borderTopColor: theme === 'dark' ? 'rgba(255, 255, 255, 0.26)' : 'rgba(255, 255, 255, 0.95)',
    shadowOpacity: theme === 'dark' ? 0.45 : 0.18
  };

  return (
    <View
      ref={overlay}
      collapsable={false}
      accessibilityViewIsModal
      onLayout={({ nativeEvent: { layout: { width, height } } }) => {
        setFrame(prev => prev.width === width && prev.height === height ? prev : { width, height });
      }}
      style={s.overlay}
    >
      {spot && frame.width > 0 && frame.height > 0 ? (
        <Svg pointerEvents="none" width={frame.width} height={frame.height} style={StyleSheet.absoluteFill}>
          <Path d={tutorialMaskPath(frame, spot, radius)} fill={scrim} fillRule="evenodd" />
          <Rect
            x={spot.x - 4}
            y={spot.y - 2}
            width={spot.width + 8}
            height={spot.height + 8}
            rx={radius + 4}
            ry={radius + 4}
            fill="none"
            stroke={theme === 'dark' ? 'rgba(0, 0, 0, 0.36)' : 'rgba(15, 17, 21, 0.10)'}
            strokeWidth={8}
          />
          <Rect
            x={spot.x - 1.5}
            y={spot.y - 0.5}
            width={spot.width + 3}
            height={spot.height + 3}
            rx={radius + 1.5}
            ry={radius + 1.5}
            fill="none"
            stroke={theme === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 17, 21, 0.18)'}
            strokeWidth={3}
          />
        </Svg>
      ) : (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: scrim }]} />
      )}
      {spot && <View pointerEvents="none" style={[s.spotFrame, {
        left: spot.x, top: spot.y, width: spot.width, height: spot.height, borderRadius: radius
      }, spotBorderStyle]} />}
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => navigate('next')} />
      {showCard && (
        <View style={[s.card, layout.card, cardSurfaceStyle]}>
          <ScrollView style={s.copy} bounces={false} showsVerticalScrollIndicator>
            <Pressable accessible={false} onPress={() => navigate('next')}>
              {targets && <Text style={[s.step, { color: palette.accentStrong }]}>{shownIndex + 1} / {targets.length}</Text>}
              <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[s.title, { color: palette.text }]}>{title}</Text>
              <Text style={[s.body, { color: palette.muted }]}>
                {failed ? 'Try again to locate the control.' : rect ? current?.body : 'Finding the control…'}
              </Text>
            </Pressable>
          </ScrollView>
          <View style={s.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip tutorial"
              onPress={() => navigate('skip')}
              style={s.skip}
            >
              <Text style={{ color: palette.text, fontWeight: '700' }}>Skip</Text>
            </Pressable>
            {failed ? <Action label="Try again" shape="pill" theme={theme} onPress={() => { setMeasureFailed(false); setAttempt(value => value + 1); }} />
              : rect ? (
                <>
                  {shownIndex > 0 && <Action label="Previous" secondary shape="pill" theme={theme}
                    onPress={() => navigate('previous')} />}
                  <Action label={finalStep ? 'Finish' : 'Next'} shape="pill" theme={theme} onPress={() => navigate('next')} />
                </>
              ) : <LoadingIndicator accessibilityLabel="Finding tutorial control" color={palette.accent} />}
          </View>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 100, elevation: 100 },
  spotFrame: { position: 'absolute', borderWidth: 1.25 },
  card: {
    position: 'absolute',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 8,
    shadowColor: '#0F1115',
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 20,
    elevation: 14
  },
  copy: { flexGrow: 0, flexShrink: 1 },
  step: { fontSize: 11, fontWeight: '800' },
  title: { fontSize: 17, fontWeight: '800', marginTop: 4 },
  body: { fontSize: 13, lineHeight: 19, marginTop: 4 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  skip: { flex: 1, minHeight: 44, justifyContent: 'center', alignSelf: 'stretch' }
});
