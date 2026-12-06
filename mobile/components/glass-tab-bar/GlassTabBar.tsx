import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSpring
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ActiveIndicator,
  BAR_HORIZONTAL_PADDING,
  COLLAPSED_HEIGHT,
  COLLAPSE_WIDTH_RATIO,
  EXPANDED_HEIGHT
} from './ActiveIndicator';
import { TabItem } from './TabItem';
import type { GlassTabConfig } from './TabItem';
import { useTabBarContext } from './TabBarContext';

const AnimatedBlurView = Animated.createAnimatedComponent(BlurView);

const INDICATOR_SPRING = { damping: 16, stiffness: 180, mass: 0.9 } as const;
const PRESS_SPRING = { damping: 18, stiffness: 260, mass: 0.7 } as const;

export interface ReactNavigationLikeProps {
  state: { index: number; routes: { key: string; name: string }[] };
  descriptors?: Record<string, { options?: { title?: string; tabBarLabel?: string; tabBarAccessibilityLabel?: string } }>;
  navigation: { emit: (arg: { type: 'tabPress'; target: string; canPreventDefault: true }) => { defaultPrevented: boolean }; navigate: (name: string) => void };
}

export interface GlassTabBarProps {
  tabs?: GlassTabConfig[];
  activeKey?: string;
  onSelect?: (key: string) => void;
  state?: ReactNavigationLikeProps['state'];
  descriptors?: ReactNavigationLikeProps['descriptors'];
  navigation?: ReactNavigationLikeProps['navigation'];
}

export function GlassTabBar({ tabs, activeKey, onSelect, state, descriptors, navigation }: GlassTabBarProps) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const { collapseProgress, expand } = useTabBarContext();

  const items: GlassTabConfig[] = useMemo(() => {
    if (tabs && tabs.length > 0) return tabs;
    if (!state) return [];
    return state.routes.map((route) => {
      const opts = descriptors?.[route.key]?.options;
      const lower = route.name.toLowerCase();
      const icon = lower.includes('search') || lower.includes('browse')
        ? 'search'
        : lower.includes('library') || lower.includes('download')
          ? 'library'
          : lower.includes('profile') || lower.includes('account')
            ? 'profile'
            : 'home';
      return {
        key: route.key,
        label: typeof opts?.tabBarLabel === 'string' ? opts.tabBarLabel : opts?.title || route.name,
        icon,
        accessibilityLabel: opts?.tabBarAccessibilityLabel
      };
    });
  }, [tabs, state, descriptors]);

  const activeIndex = useMemo(() => {
    if (state) return Math.max(0, state.index);
    const idx = items.findIndex((item) => item.key === activeKey);
    return idx >= 0 ? idx : 0;
  }, [state, items, activeKey]);

  const count = Math.max(1, items.length);
  const fullBarWidth = Math.max(240, screenWidth - 32);
  const expandedInnerWidth = useSharedValue(fullBarWidth - BAR_HORIZONTAL_PADDING * 2);
  const indicatorPos = useSharedValue(activeIndex);
  const targetPos = useSharedValue(activeIndex);
  const pressProgress = useSharedValue(0);
  const dragSpeed = useSharedValue(0);
  const lastCrossedIndex = useSharedValue(activeIndex);

  useEffect(() => {
    expandedInnerWidth.value = fullBarWidth - BAR_HORIZONTAL_PADDING * 2;
  }, [fullBarWidth, expandedInnerWidth]);

  useEffect(() => {
    targetPos.value = activeIndex;
    indicatorPos.value = withSpring(activeIndex, INDICATOR_SPRING);
    lastCrossedIndex.value = activeIndex;
  }, [activeIndex, indicatorPos, targetPos, lastCrossedIndex]);

  const selectIndexRef = useRef((idx: number) => {
    const clamped = Math.max(0, Math.min(items.length - 1, idx));
    const chosen = items[clamped];
    if (!chosen) return;
    if (state && navigation) {
      const route = state.routes[clamped];
      const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!event.defaultPrevented && state.index !== clamped) {
        navigation.navigate(route.name);
      }
      return;
    }
    onSelect?.(chosen.key);
  });
  selectIndexRef.current = (idx: number) => {
    const clamped = Math.max(0, Math.min(items.length - 1, idx));
    const chosen = items[clamped];
    if (!chosen) return;
    if (state && navigation) {
      const route = state.routes[clamped];
      const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!event.defaultPrevented && state.index !== clamped) {
        navigation.navigate(route.name);
      }
      return;
    }
    onSelect?.(chosen.key);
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
      const barW = interpolate(
        collapseProgress.value,
        [0, 1],
        [expandedInnerWidth.value, expandedInnerWidth.value * COLLAPSE_WIDTH_RATIO],
        Extrapolation.CLAMP
      );
      const slotW = barW / count;
      const pos = Math.max(0, Math.min(count - 1, (x - BAR_HORIZONTAL_PADDING) / slotW - 0.5));
      indicatorPos.value = pos;
      targetPos.value = pos;
      const nearest = Math.max(0, Math.min(count - 1, Math.round(pos)));
      if (nearest !== lastCrossedIndex.value) {
        lastCrossedIndex.value = nearest;
        runOnJS(triggerHaptic)();
      }
      return nearest;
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
        const barW = interpolate(
          collapseProgress.value,
          [0, 1],
          [expandedInnerWidth.value, expandedInnerWidth.value * COLLAPSE_WIDTH_RATIO],
          Extrapolation.CLAMP
        );
        const slotW = barW / count;
        const idx = Math.max(0, Math.min(count - 1, Math.floor((event.x - BAR_HORIZONTAL_PADDING) / slotW)));
        targetPos.value = idx;
        indicatorPos.value = withSpring(idx, INDICATOR_SPRING);
        lastCrossedIndex.value = idx;
        runOnJS(triggerHaptic)();
        runOnJS(triggerSelection)(idx);
      });

    const drag = Gesture.Pan()
      .minDistance(6)
      .onTouchesDown(() => {
        'worklet';
        if (collapseProgress.value <= 0.45) {
          pressProgress.value = withSpring(1, PRESS_SPRING);
        }
      })
      .onTouchesCancelled(() => {
        'worklet';
        pressProgress.value = withSpring(0, PRESS_SPRING);
      })
      .onStart((event) => {
        'worklet';
        if (collapseProgress.value > 0.45) {
          runOnJS(expand)();
        }
        pressProgress.value = withSpring(1, PRESS_SPRING);
        updateFromX(event.x);
      })
      .onUpdate((event) => {
        'worklet';
        dragSpeed.value = Math.min(1, Math.abs(event.velocityX) / 1400);
        updateFromX(event.x);
      })
      .onFinalize(() => {
        'worklet';
        const nearest = Math.max(0, Math.min(count - 1, Math.round(indicatorPos.value)));
        pressProgress.value = withSpring(0, PRESS_SPRING);
        dragSpeed.value = withSpring(0, PRESS_SPRING);
        targetPos.value = nearest;
        indicatorPos.value = withSpring(nearest, INDICATOR_SPRING);
        runOnJS(triggerSelection)(nearest);
      });

    const hold = Gesture.Pan()
      .activateAfterLongPress(130)
      .onStart((event) => {
        'worklet';
        if (collapseProgress.value > 0.45) {
          runOnJS(expand)();
        }
        pressProgress.value = withSpring(1, PRESS_SPRING);
        updateFromX(event.x);
        runOnJS(triggerHaptic)();
      })
      .onUpdate((event) => {
        'worklet';
        dragSpeed.value = Math.min(1, Math.abs(event.velocityX) / 1400);
        updateFromX(event.x);
      })
      .onFinalize(() => {
        'worklet';
        const nearest = Math.max(0, Math.min(count - 1, Math.round(indicatorPos.value)));
        pressProgress.value = withSpring(0, PRESS_SPRING);
        dragSpeed.value = withSpring(0, PRESS_SPRING);
        targetPos.value = nearest;
        indicatorPos.value = withSpring(nearest, INDICATOR_SPRING);
        runOnJS(triggerSelection)(nearest);
      });

    return Gesture.Exclusive(drag, hold, tap);
  }, [count, collapseProgress, expandedInnerWidth, indicatorPos, targetPos, pressProgress, dragSpeed, lastCrossedIndex, expand, triggerHaptic, triggerSelection]);

  const shellStyle = useAnimatedStyle(() => {
    const w = interpolate(
      collapseProgress.value,
      [0, 1],
      [fullBarWidth, fullBarWidth * COLLAPSE_WIDTH_RATIO],
      Extrapolation.CLAMP
    );
    const h = interpolate(
      collapseProgress.value,
      [0, 1],
      [EXPANDED_HEIGHT, COLLAPSED_HEIGHT],
      Extrapolation.CLAMP
    );
    return { width: w, height: h, borderRadius: h / 2 };
  });

  const blurProps = useAnimatedProps(() => ({
    intensity: interpolate(collapseProgress.value, [0, 1], [46, 66], Extrapolation.CLAMP)
  }));

  if (items.length === 0) return null;

  return (
    <View pointerEvents="box-none" style={[styles.anchor, { bottom: Math.max(insets.bottom, 0) + 12 }]}>
      <GestureDetector gesture={gesture}>
        <Animated.View style={[styles.shell, shellStyle]}>
          <View pointerEvents="none" style={styles.glassClip}>
            {Platform.OS === 'ios' ? (
              <AnimatedBlurView animatedProps={blurProps} tint="light" style={StyleSheet.absoluteFill} />
            ) : null}
            <View
              style={[
                StyleSheet.absoluteFill,
                Platform.OS === 'ios' ? styles.iosOverlay : styles.androidFallback
              ]}
            />
            <LinearGradient
              colors={['rgba(255,255,255,0.22)', 'rgba(255,255,255,0)']}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 0.45 }}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={['rgba(255,255,255,0.35)', 'rgba(255,220,180,0.12)', 'rgba(255,255,255,0.05)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.strokeRing}
            />
            <View style={styles.topEdgeHighlight} />
          </View>

          <ActiveIndicator
            tabCount={count}
            expandedInnerWidth={expandedInnerWidth}
            indicatorPos={indicatorPos}
            targetPos={targetPos}
            pressProgress={pressProgress}
            collapseProgress={collapseProgress}
            dragSpeed={dragSpeed}
          />

          <View style={styles.row}>
            {items.map((item, idx) => (
              <TabItem
                key={item.key}
                item={item}
                index={idx}
                active={idx === activeIndex}
                indicatorPos={indicatorPos}
                targetPos={targetPos}
                pressProgress={pressProgress}
                collapseProgress={collapseProgress}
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
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.28,
    shadowRadius: 24,
    elevation: 14
  },
  glassClip: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 999,
    overflow: 'hidden'
  },
  iosOverlay: {
    backgroundColor: 'rgba(255, 255, 255, 0.72)'
  },
  androidFallback: {
    backgroundColor: 'rgba(245, 246, 248, 0.96)'
  },
  strokeRing: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    opacity: 0.35
  },
  topEdgeHighlight: {
    position: 'absolute',
    top: 0,
    left: 22,
    right: 22,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.38)'
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: BAR_HORIZONTAL_PADDING
  }
});
