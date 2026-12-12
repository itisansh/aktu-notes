import LoadingIndicator from './LoadingIndicator';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import Action from './Action';
import IconButton from './IconButton';
import { BackIcon } from './StudyArtwork';
import { Text } from './Typography';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';
import { measureTutorialView, nextTutorialFrame } from '../services/tutorial-measure';
import { relativeTutorialRect, tutorialLayout, tutorialNavigation, TUTORIAL_STEPS } from '../services/tutorial-model';
import type { TutorialBridge, TutorialRect, TutorialTarget } from '../services/tutorial-model';

const PREPARE_TIMEOUT_MS = 3000;

export default function OnboardingTutorial({
  theme, onDone, bridge, blurTarget
}: {
  theme: ThemeMode;
  onDone: () => void;
  bridge: React.RefObject<TutorialBridge | null>;
  blurTarget: React.RefObject<View | null>;
}) {
  const [targets, setTargets] = useState<readonly TutorialTarget[] | null>(null);
  const [prepareFailed, setPrepareFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [layoutVersion, setLayoutVersion] = useState(0);
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const [measurement, setMeasurement] = useState<{ key: string; rect: TutorialRect | null } | null>(null);
  const { fontScale, width: windowWidth, height: windowHeight } = useWindowDimensions();
  const overlay = useRef<View | null>(null);
  const stepLocked = useRef(false);
  const finished = useRef(false);
  const insets = useSafeAreaInsets();
  const palette = getTheme(theme);
  const target = targets?.[index];
  const current = target ? TUTORIAL_STEPS[target] : null;
  const key = [target, attempt, layoutVersion, frame.width, frame.height, windowWidth, windowHeight, fontScale, insets.top, insets.right, insets.bottom, insets.left].join(':');
  const resolved = measurement?.key === key;
  const rect = resolved ? measurement.rect : null;
  const failed = prepareFailed || (resolved && !rect);

  useEffect(() => {
    if (targets) return bridge.current?.onLayoutChange(() => setLayoutVersion(value => value + 1));
  }, [bridge, targets]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, []);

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
      setMeasurement({ key, rect: next });
    };
    void resolve();
    return () => controller.abort();
  }, [bridge, frame.width, frame.height, key, target]);

  useLayoutEffect(() => {
    if (resolved && rect) stepLocked.current = false;
  }, [resolved, rect]);

  function navigate(action: 'next' | 'previous' | 'skip') {
    if (finished.current) return;
    const destination = tutorialNavigation(index, targets?.length ?? 0, action, !!rect, stepLocked.current);
    if (destination === null) return;
    if (destination === 'finished') {
      finished.current = true;
      onDone();
      return;
    }
    stepLocked.current = true;
    setIndex(destination);
  }

  const layout = tutorialLayout(frame, insets, rect);
  const { spot, arrow } = layout;
  const scrim = theme === 'dark' ? 'rgba(0,0,0,0.56)' : 'rgba(15,17,21,0.37)';
  const blurredRegions = spot ? [
    { x: 0, y: 0, width: frame.width, height: spot.y },
    { x: 0, y: spot.y, width: spot.x, height: spot.height },
    { x: spot.x + spot.width, y: spot.y, width: frame.width - spot.x - spot.width, height: spot.height },
    { x: 0, y: spot.y + spot.height, width: frame.width, height: frame.height - spot.y - spot.height }
  ] : [];
  const finalStep = targets !== null && index === targets.length - 1;
  const title = failed ? 'Could not find this control' : current?.title ?? 'App walkthrough';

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
      {spot ? blurredRegions.map(({ x, y, width, height }, region) => width > 0 && height > 0 && (
        <View key={region} pointerEvents="none" style={[s.region, { left: x, top: y, width, height }]}>
          <BlurView blurTarget={blurTarget} blurMethod="dimezisBlurViewSdk31Plus"
            intensity={28} tint={theme} style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: scrim }]} />
        </View>
      )) : <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: scrim }]} />}
      {spot && <View pointerEvents="none" style={[s.ring, {
        left: spot.x, top: spot.y, width: spot.width, height: spot.height, borderColor: palette.accentStrong
      }]} />}
      {arrow && <TutorialArrow arrow={arrow} width={frame.width} height={frame.height} color={palette.accentStrong} />}
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => navigate('next')} />
      {frame.width > 0 && frame.height > 0 && (
        <Pressable accessible={false} onPress={() => navigate('next')} style={[
          s.card, layout.card, { backgroundColor: palette.card, borderColor: palette.line }
        ]}>
          <ScrollView style={s.copy} bounces={false} showsVerticalScrollIndicator>
            <Pressable accessible={false} onPress={() => navigate('next')}>
              {targets && <Text style={[s.step, { color: palette.accentStrong }]}>{index + 1} / {targets.length}</Text>}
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
              onPress={event => { event.stopPropagation(); navigate('skip'); }}
              style={s.skip}
            >
              <Text style={{ color: palette.text, fontWeight: '700' }}>Skip</Text>
            </Pressable>
            {failed ? <Action label="Try again" shape="pill" theme={theme} onPress={() => setAttempt(value => value + 1)} />
              : rect ? (
                <>
                  {index > 0 && <IconButton label="Previous step" palette={palette}
                    onPress={() => navigate('previous')} icon={color => <BackIcon color={color} />} />}
                  <Action label={finalStep ? 'Finish' : 'Next'} shape="pill" theme={theme} onPress={() => navigate('next')} />
                </>
              ) : <LoadingIndicator accessibilityLabel="Finding tutorial control" color={palette.accent} />}
          </View>
        </Pressable>
      )}
    </View>
  );
}

function TutorialArrow({ arrow, width, height, color }: {
  arrow: { x1: number; y1: number; x2: number; y2: number };
  width: number; height: number; color: string;
}) {
  const { x1, y1, x2, y2 } = arrow;
  const distance = Math.max(1, Math.hypot(x2 - x1, y2 - y1));
  const dx = (x2 - x1) / distance;
  const dy = (y2 - y1) / distance;
  const leftX = x2 - dx * 8 + dy * 4;
  const leftY = y2 - dy * 8 - dx * 4;
  const rightX = x2 - dx * 8 - dy * 4;
  const rightY = y2 - dy * 8 + dx * 4;
  return (
    <Svg pointerEvents="none" width={width} height={height} style={StyleSheet.absoluteFill}>
      <Path d={`M ${x1} ${y1} L ${x2} ${y2} M ${leftX} ${leftY} L ${x2} ${y2} L ${rightX} ${rightY}`}
        fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

const s = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 100, elevation: 100 },
  region: { position: 'absolute', overflow: 'hidden' },
  ring: { position: 'absolute', borderWidth: 2, borderRadius: 14 },
  card: { position: 'absolute', borderWidth: 1, borderRadius: 20, padding: 12, gap: 6 },
  copy: { flexGrow: 0, flexShrink: 1 },
  step: { fontSize: 11, fontWeight: '800' },
  title: { fontSize: 17, fontWeight: '800', marginTop: 4 },
  body: { fontSize: 13, lineHeight: 19, marginTop: 4 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  skip: { flex: 1, minHeight: 44, justifyContent: 'center', alignSelf: 'stretch' }
});
