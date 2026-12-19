import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Extrapolation,
  ReduceMotion,
  cancelAnimation,
  interpolate,
  runOnJS,
  runOnUI,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withDelay,
  withTiming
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

const INDICATOR_SPRING = { damping: 22, stiffness: 560, mass: 0.6 } as const;
const PRESS_SPRING = { damping: 14, stiffness: 440, mass: 0.55 } as const;

export interface GlassTabBarProps {
  tabs: GlassTabConfig[];
  activeKey: string;
  onSelect: (key: string) => void;
  onProfileMenu?: () => void;
  theme?: ThemeMode;
  settingsTabRef?: React.Ref<View>;
}

function GlassTabBar({ tabs, activeKey, onSelect, onProfileMenu, theme = 'light', settingsTabRef }: GlassTabBarProps) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const { collapseProgress } = useTabBarContext();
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
  const selectedIndex = useSharedValue(activeIndex);
  const pointerId = useSharedValue(-1);
  const releasedIndex = useSharedValue(-1);
  const pressOrigin = useSharedValue<number | null>(null);
  const lastScrubIndex = useSharedValue(-1);
  const profileHold = useSharedValue(0);
  const profileHeld = useSharedValue(false);
  const profileIndex = tabs.findIndex(item => item.key === 'profile');
  const hasProfileMenu = Boolean(onProfileMenu);
  const profileMenuRef = useRef(onProfileMenu);
  profileMenuRef.current = onProfileMenu;
  const pendingProfileTap = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => {
    clearTimeout(pendingProfileTap.current);
    cancelAnimation(profileHold);
  }, [profileHold]);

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
      runOnUI((measuredIndex: number, center: number, slotWidth: number) => {
        'worklet';
        const progress = collapseProgress.value;
        if (progress > 0.05 && progress < 0.95) return;
        const centers = progress <= 0.05 ? expandedCenters : collapsedCenters;
        const measuredWidth = progress <= 0.05 ? expandedSlotWidth : collapsedSlotWidth;
        const next = centers.value.slice();
        if (next[measuredIndex] === center && measuredWidth.value === slotWidth) return;
        next[measuredIndex] = center;
        centers.value = next;
        for (let item = 0; item < count; item++) {
          if (!Number.isFinite(next[item]) || next[item] <= 0) return;
        }
        measuredWidth.value = slotWidth;
      })(index, x + width / 2, width);
    },
    [collapseProgress, count, expandedCenters, collapsedCenters, expandedSlotWidth, collapsedSlotWidth]
  );

  useEffect(() => {
    selectedIndex.value = activeIndex;
    if (Math.abs(targetPos.value - activeIndex) > 0.001) {
      targetPos.value = activeIndex;
      indicatorPos.value = withSpring(activeIndex, INDICATOR_SPRING);
    }
  }, [activeIndex, indicatorPos, targetPos, selectedIndex]);

  const selectIndexRef = useRef((_idx: number) => {});
  selectIndexRef.current = (idx: number) => {
    const clamped = Math.max(0, Math.min(tabs.length - 1, idx));
    const chosen = tabs[clamped];
    if (chosen) onSelect(chosen.key);
  };

  const triggerProfileMenu = useCallback(() => {
    clearTimeout(pendingProfileTap.current);
    pendingProfileTap.current = undefined;
    runOnUI(() => {
      'worklet';
      const destination = profileIndex >= 0 ? profileIndex : selectedIndex.value;
      selectedIndex.value = destination;
      targetPos.value = destination;
      indicatorPos.value = withSpring(destination, INDICATOR_SPRING);
    })();
    profileMenuRef.current?.();
  }, [profileIndex, targetPos, selectedIndex, indicatorPos]);

  const triggerSelection = useCallback((idx: number) => {
    if (idx === profileIndex && profileMenuRef.current) {
      if (pendingProfileTap.current !== undefined) {
        triggerProfileMenu();
      } else {
        pendingProfileTap.current = setTimeout(() => {
          pendingProfileTap.current = undefined;
          selectIndexRef.current(idx);
        }, 260);
      }
      return;
    }
    clearTimeout(pendingProfileTap.current);
    pendingProfileTap.current = undefined;
    selectIndexRef.current(idx);
  }, [profileIndex, triggerProfileMenu]);

  const pauseProfileTap = useCallback(() => clearTimeout(pendingProfileTap.current), []);
  const cancelProfileTap = useCallback(() => {
    clearTimeout(pendingProfileTap.current);
    pendingProfileTap.current = undefined;
  }, []);

  const triggerHaptic = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, []);

  const triggerScrubHaptic = useCallback(() => {
    void Haptics.selectionAsync().catch(() => {});
  }, []);

  const gesture = useMemo(() => {
    const getWidth = () => {
      'worklet';
      return computeShellWidth(fullBarWidth.value, collapseProgress.value);
    };
    const isInside = (x: number, y: number) => {
      'worklet';
      const height = EXPANDED_HEIGHT + (COLLAPSED_HEIGHT - EXPANDED_HEIGHT) * collapseProgress.value;
      return x >= 0 && x <= getWidth() && y >= -12 && y <= height + 12;
    };
    return Gesture.Manual()
      .onTouchesDown((event, manager) => {
        'worklet';
        const touch = event.changedTouches[0];
        if (!touch || event.numberOfTouches !== 1 || pointerId.value !== -1) {
          manager.fail();
          return;
        }
        pointerId.value = touch.id;
        runOnJS(pauseProfileTap)();
        releasedIndex.value = -1;
        const index = tabIndexFromX(touch.x, count, getWidth());
        pressOrigin.value = touch.x;
        lastScrubIndex.value = index;
        profileHeld.value = false;
        cancelAnimation(profileHold);
        profileHold.value = 0;
        if (index === profileIndex && hasProfileMenu) {
          profileHold.value = withDelay(500, withTiming(1, { duration: 0 }, finished => {
            if (finished) {
              profileHeld.value = true;
              runOnJS(triggerProfileMenu)();
            }
          }), ReduceMotion.Never);
        }
        targetPos.value = index;
        indicatorPos.value = withSpring(index, INDICATOR_SPRING);
        pressProgress.value = withSpring(1, PRESS_SPRING);
        manager.activate();
      })
      .onTouchesMove((event, manager) => {
        'worklet';
        const touch = event.changedTouches.find(item => item.id === pointerId.value);
        if (!touch) return;
        if (!isInside(touch.x, touch.y)) {
          manager.fail();
          return;
        }
        // Keep the selection centered during slight finger movements.
        if (pressOrigin.value !== null && Math.abs(touch.x - pressOrigin.value) < 8) return;
        pressOrigin.value = null;
        const hoveredIndex = tabIndexFromX(touch.x, count, getWidth());
        if (hoveredIndex !== profileIndex) cancelAnimation(profileHold);
        if (hoveredIndex !== lastScrubIndex.value) {
          lastScrubIndex.value = hoveredIndex;
          runOnJS(triggerScrubHaptic)();
        }
        const position = tabPositionFromX(touch.x, count, getWidth());
        targetPos.value = position;
        indicatorPos.value = withSpring(position, INDICATOR_SPRING);
      })
      .onTouchesUp((event, manager) => {
        'worklet';
        const touch = event.changedTouches.find(item => item.id === pointerId.value);
        if (!touch || !isInside(touch.x, touch.y)) {
          manager.fail();
          return;
        }
        releasedIndex.value = tabIndexFromX(pressOrigin.value ?? touch.x, count, getWidth());
        manager.end();
      })
      .onTouchesCancelled((_, manager) => {
        'worklet';
        manager.fail();
      })
      .onFinalize((_, success) => {
        'worklet';
        const index = releasedIndex.value;
        releasedIndex.value = -1;
        lastScrubIndex.value = -1;
        pointerId.value = -1;
        cancelAnimation(profileHold);
        const held = profileHeld.value;
        profileHeld.value = false;
        pressProgress.value = withSpring(0, PRESS_SPRING);
        const target = success && index >= 0 && !held ? index : selectedIndex.value;
        if (targetPos.value !== target) {
          targetPos.value = target;
          indicatorPos.value = withSpring(target, INDICATOR_SPRING);
        }
        if (success && index >= 0 && !held) {
          runOnJS(triggerHaptic)();
          runOnJS(triggerSelection)(index);
        }
        if (!success) runOnJS(cancelProfileTap)();
      });
  }, [count, collapseProgress, fullBarWidth, indicatorPos, targetPos, pressProgress, selectedIndex, pointerId, releasedIndex, pressOrigin, lastScrubIndex, triggerHaptic, triggerScrubHaptic, triggerSelection, profileHold, profileHeld, profileIndex, hasProfileMenu, triggerProfileMenu, pauseProfileTap, cancelProfileTap]);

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
                  borderColor: isDark ? 'rgba(84,84,88,0.52)' : 'rgba(15,17,21,0.08)',
                  backgroundColor: isDark ? 'transparent' : 'rgba(255,255,255,0.06)'
                }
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
            targetPos={targetPos}
            pressProgress={pressProgress}
            collapseProgress={collapseProgress}
            theme={theme}
          />

          <View style={styles.row}>
            {tabs.map((item, idx) => (
              <TabItem
                key={item.key}
                item={item}
                tabRef={item.key === 'profile' ? settingsTabRef : undefined}
                onActivate={triggerSelection}
                onAccountOptions={item.key === 'profile' ? triggerProfileMenu : undefined}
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

const MemoGlassTabBar = React.memo(GlassTabBar);
export { MemoGlassTabBar as GlassTabBar };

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
    shadowOpacity: 0.11,
    shadowRadius: 24,
    elevation: 8,
    overflow: 'visible'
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
    backgroundColor: 'rgba(25, 25, 25, 0.88)'
  },
  darkAndroidFallback: {
    backgroundColor: 'rgba(25, 25, 25, 0.94)'
  },
  strokeRing: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 999,
    borderWidth: 1
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: BAR_HORIZONTAL_PADDING,
    zIndex: 1
  }
});
