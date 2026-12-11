import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ActiveIndicator,
  BAR_HORIZONTAL_PADDING,
  COLLAPSED_HEIGHT,
  COLLAPSE_WIDTH_RATIO,
  EXPANDED_HEIGHT
} from './ActiveIndicator';
import { computeShellWidth, tabIndexFromX, tabPositionFromX } from './tab-layout';
import { TabItem } from './TabItem';
import type { GlassTabConfig } from './TabItem';
import { useTabBarContext } from './TabBarContext';
import type { ThemeMode } from '../../services/theme';

const INDICATOR_SPRING = { damping: 16, stiffness: 180, mass: 0.9 } as const;
const PRESS_SPRING = { damping: 18, stiffness: 260, mass: 0.7 } as const;

export interface GlassTabBarProps {
  tabs: GlassTabConfig[];
  activeKey: string;
  onSelect: (key: string) => void;
  theme?: ThemeMode;
}

export function GlassTabBar({ tabs, activeKey, onSelect, theme = 'light' }: GlassTabBarProps) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const { collapseProgress, expand } = useTabBarContext();
  const isDark = theme === 'dark';

  const activeIndex = useMemo(() => {
    const idx = tabs.findIndex((item) => item.key === activeKey);
    return idx >= 0 ? idx : 0;
  }, [tabs, activeKey]);

  const count = Math.max(1, tabs.length);
  const fullBarWidthPx = Math.max(240, Math.min(screenWidth - 32, 520));
  const fullBarWidth = useSharedValue(fullBarWidthPx);
  const expandedCenters = useSharedValue<number[]>([]);
  const collapsedCenters = useSharedValue<number[]>([]);
  const expandedSlotWidth = useSharedValue(0);
  const collapsedSlotWidth = useSharedValue(0);
  const indicatorPos = useSharedValue(activeIndex);
  const targetPos = useSharedValue(activeIndex);
  const pressProgress = useSharedValue(0);
  const panActivated = useSharedValue(false);
  const lastCrossedIndex = useSharedValue(activeIndex);

  useEffect(() => {
    fullBarWidth.value = fullBarWidthPx;
    expandedCenters.value = [];
    collapsedCenters.value = [];
    expandedSlotWidth.value = 0;
    collapsedSlotWidth.value = 0;
  }, [fullBarWidthPx, count, fullBarWidth, expandedCenters, collapsedCenters, expandedSlotWidth, collapsedSlotWidth]);

  const handleMeasureTab = useCallback(
    (index: number, x: number, width: number) => {
      if (width <= 0) return;
      const center = x + width / 2;
      const progress = collapseProgress.value;
      if (progress <= 0.05) {
        const next = expandedCenters.value.slice();
        next[index] = center;
        if (next.length === count && next.every((v) => typeof v === 'number' && v > 0)) {
          expandedCenters.value = next;
          expandedSlotWidth.value = width;
        } else {
          expandedCenters.value = next;
        }
      } else if (progress >= 0.95) {
        const next = collapsedCenters.value.slice();
        next[index] = center;
        if (next.length === count && next.every((v) => typeof v === 'number' && v > 0)) {
          collapsedCenters.value = next;
          collapsedSlotWidth.value = width;
        } else {
          collapsedCenters.value = next;
        }
      }
    },
    [collapseProgress, count, expandedCenters, collapsedCenters, expandedSlotWidth, collapsedSlotWidth]
  );

  useEffect(() => {
    targetPos.value = activeIndex;
    indicatorPos.value = withSpring(activeIndex, INDICATOR_SPRING);
    lastCrossedIndex.value = activeIndex;
  }, [activeIndex, indicatorPos, targetPos, lastCrossedIndex]);

  const selectIndexRef = useRef((_idx: number) => {});
  selectIndexRef.current = (idx: number) => {
    const clamped = Math.max(0, Math.min(tabs.length - 1, idx));
    const chosen = tabs[clamped];
    if (chosen) onSelect(chosen.key);
  };

  const triggerSelection = useCallback((idx: number) => {
    selectIndexRef.current(idx);
  }, []);

  const triggerHaptic = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, []);

  const gesture = useMemo(() => {
    const updateFromX = (x: number) => {
      'worklet';
      const shellW = computeShellWidth(fullBarWidth.value, collapseProgress.value);
      const pos = tabPositionFromX(x, count, shellW, BAR_HORIZONTAL_PADDING);
      indicatorPos.value = pos;
      targetPos.value = pos;
      const nearest = Math.max(0, Math.min(count - 1, Math.round(pos)));
      if (nearest !== lastCrossedIndex.value) {
        lastCrossedIndex.value = nearest;
      }
      return nearest;
    };

    const createPan = (longPressMs?: number) => {
      const pan = Gesture.Pan();
      if (longPressMs) pan.activateAfterLongPress(longPressMs);
      else pan.minDistance(6);

      return pan
        .onTouchesDown(() => {
          'worklet';
          if (!longPressMs && collapseProgress.value <= 0.45) {
            pressProgress.value = withSpring(1, PRESS_SPRING);
          }
        })
        .onTouchesCancelled(() => {
          'worklet';
          pressProgress.value = withSpring(0, PRESS_SPRING);
        })
        .onStart((event) => {
          'worklet';
          panActivated.value = true;
          if (collapseProgress.value > 0.45) {
            runOnJS(expand)();
          }
          pressProgress.value = withSpring(1, PRESS_SPRING);
          updateFromX(event.x);
          if (longPressMs) runOnJS(triggerHaptic)();
        })
        .onUpdate((event) => {
          'worklet';
          updateFromX(event.x);
        })
        .onFinalize((_, success) => {
          'worklet';
          const wasActivated = panActivated.value;
          panActivated.value = false;
          pressProgress.value = withSpring(0, PRESS_SPRING);
          if (!success) {
            if (wasActivated) {
              targetPos.value = activeIndex;
              indicatorPos.value = withSpring(activeIndex, INDICATOR_SPRING);
            }
            return;
          }
          const nearest = Math.max(0, Math.min(count - 1, Math.round(indicatorPos.value)));
          targetPos.value = nearest;
          indicatorPos.value = withSpring(nearest, INDICATOR_SPRING);
          if (!longPressMs) runOnJS(triggerHaptic)();
          runOnJS(triggerSelection)(nearest);
        });
    };

    const tap = Gesture.Tap()
      .maxDuration(250)
      .onEnd((event, success) => {
        'worklet';
        pressProgress.value = withSpring(0, PRESS_SPRING);
        if (!success) return;
        if (collapseProgress.value > 0.45) {
          runOnJS(expand)();
          return;
        }
        const shellW = computeShellWidth(fullBarWidth.value, collapseProgress.value);
        const idx = tabIndexFromX(event.x, count, shellW, BAR_HORIZONTAL_PADDING);
        targetPos.value = idx;
        indicatorPos.value = withSpring(idx, INDICATOR_SPRING);
        lastCrossedIndex.value = idx;
        runOnJS(triggerHaptic)();
        runOnJS(triggerSelection)(idx);
      });

    return Gesture.Exclusive(createPan(), createPan(130), tap);
  }, [activeIndex, count, collapseProgress, fullBarWidth, indicatorPos, targetPos, pressProgress, panActivated, lastCrossedIndex, expand, triggerHaptic, triggerSelection]);

  const shellStyle = useAnimatedStyle(() => {
    const w = computeShellWidth(fullBarWidth.value, collapseProgress.value, COLLAPSE_WIDTH_RATIO);
    const h = interpolate(
      collapseProgress.value,
      [0, 1],
      [EXPANDED_HEIGHT, COLLAPSED_HEIGHT],
      Extrapolation.CLAMP
    );
    return { width: w, height: h, borderRadius: h / 2 };
  });

  if (tabs.length === 0) return null;

  return (
    <View pointerEvents="box-none" style={[styles.anchor, { bottom: Math.max(insets.bottom, 0) + 12 }]}>
      <GestureDetector gesture={gesture}>
        <Animated.View style={[styles.shell, shellStyle]}>
          <View pointerEvents="none" style={styles.glassClip}>
            {Platform.OS === 'ios' ? (
              <BlurView intensity={50} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
            ) : null}
            <View
              style={[
                StyleSheet.absoluteFill,
                isDark
                  ? (Platform.OS === 'ios' ? styles.darkIosOverlay : styles.darkAndroidFallback)
                  : (Platform.OS === 'ios' ? styles.lightIosOverlay : styles.lightAndroidFallback)
              ]}
            />
            <View
              style={[
                StyleSheet.absoluteFill,
                styles.strokeRing,
                {
                  borderColor: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(15,17,21,0.08)',
                  backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.06)'
                }
              ]}
            />
            <View
              style={[
                styles.topEdgeHighlight,
                { backgroundColor: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.9)' }
              ]}
            />
          </View>

          <ActiveIndicator
            tabCount={count}
            fullBarWidth={fullBarWidth}
            expandedCenters={expandedCenters}
            collapsedCenters={collapsedCenters}
            expandedSlotWidth={expandedSlotWidth}
            collapsedSlotWidth={collapsedSlotWidth}
            indicatorPos={indicatorPos}
            pressProgress={pressProgress}
            collapseProgress={collapseProgress}
            theme={theme}
          />

          <View style={styles.row}>
            {tabs.map((item, idx) => (
              <TabItem
                key={item.key}
                item={item}
                onActivate={() => { expand(); triggerSelection(idx); }}
                onMeasure={handleMeasureTab}
                index={idx}
                active={idx === activeIndex}
                indicatorPos={indicatorPos}
                targetPos={targetPos}
                pressProgress={pressProgress}
                collapseProgress={collapseProgress}
                theme={theme}
              />
            ))}
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 50
  },
  shell: {
    shadowColor: '#0F1115',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 12
  },
  glassClip: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 999,
    overflow: 'hidden'
  },
  lightIosOverlay: {
    backgroundColor: 'rgba(255, 255, 255, 0.78)'
  },
  lightAndroidFallback: {
    backgroundColor: 'rgba(255, 255, 255, 0.96)'
  },
  darkIosOverlay: {
    backgroundColor: 'rgba(28, 29, 34, 0.74)'
  },
  darkAndroidFallback: {
    backgroundColor: 'rgba(27, 28, 32, 0.95)'
  },
  strokeRing: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 999,
    borderWidth: 1
  },
  topEdgeHighlight: {
    position: 'absolute',
    top: 0,
    left: 22,
    right: 22,
    height: 1
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: BAR_HORIZONTAL_PADDING
  }
});
