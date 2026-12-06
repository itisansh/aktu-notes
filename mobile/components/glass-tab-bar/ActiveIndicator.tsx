import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle } from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import type { ThemeMode } from '../../services/theme';

export const BAR_HORIZONTAL_PADDING = 6;
export const COLLAPSE_WIDTH_RATIO = 0.72;
export const EXPANDED_HEIGHT = 72;
export const COLLAPSED_HEIGHT = 56;

interface ActiveIndicatorProps {
  tabCount: number;
  expandedInnerWidth: SharedValue<number>;
  indicatorPos: SharedValue<number>;
  pressProgress: SharedValue<number>;
  collapseProgress: SharedValue<number>;
  theme: ThemeMode;
}

export const ActiveIndicator = React.memo(function ActiveIndicator({
  tabCount,
  expandedInnerWidth,
  indicatorPos,
  pressProgress,
  collapseProgress,
  theme
}: ActiveIndicatorProps) {
  const isDark = theme === 'dark';

  const containerStyle = useAnimatedStyle(() => {
    const barInnerW = interpolate(
      collapseProgress.value,
      [0, 1],
      [expandedInnerWidth.value, expandedInnerWidth.value * COLLAPSE_WIDTH_RATIO],
      Extrapolation.CLAMP
    );
    const slotW = Math.max(44, barInnerW / Math.max(1, tabCount));
    const collapsedCapsuleW = Math.min(slotW - 4, 48);
    const capsuleW = interpolate(
      collapseProgress.value,
      [0, 1],
      [Math.max(40, slotW - 4), collapsedCapsuleW],
      Extrapolation.CLAMP
    );
    const capsuleH = interpolate(
      collapseProgress.value,
      [0, 1],
      [EXPANDED_HEIGHT - 12, COLLAPSED_HEIGHT - 12],
      Extrapolation.CLAMP
    );

    const centerX = BAR_HORIZONTAL_PADDING + (indicatorPos.value + 0.5) * slotW;
    const pressScale = interpolate(pressProgress.value, [0, 1], [1, 1.16], Extrapolation.CLAMP);
    const liftY = interpolate(pressProgress.value, [0, 1], [0, -4], Extrapolation.CLAMP);

    return {
      width: capsuleW,
      height: capsuleH,
      borderRadius: capsuleH / 2,
      transform: [
        { translateX: centerX - capsuleW / 2 },
        { translateY: liftY },
        { scaleX: pressScale },
        { scaleY: pressScale }
      ]
    };
  });

  const rimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(pressProgress.value, [0, 1], [0.45, 1], Extrapolation.CLAMP)
  }));

  const frostOverlayStyle = useAnimatedStyle(() => {
    const alpha = interpolate(
      pressProgress.value,
      [0, 1],
      [isDark ? 0.18 : 0.85, isDark ? 0.28 : 0.96],
      Extrapolation.CLAMP
    ).toFixed(3);
    return {
      backgroundColor: isDark ? `rgba(255, 255, 255, ${alpha})` : `rgba(232, 234, 237, ${alpha})`
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[styles.capsule, containerStyle]}>
      <View
        style={[
          styles.clip,
          { borderColor: isDark ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.9)' }
        ]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, frostOverlayStyle]} />
        <Animated.View style={[StyleSheet.absoluteFill, rimStyle]}>
          <View
            style={[
              styles.rimBorder,
              { backgroundColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,17,21,0.03)' }
            ]}
          />
          <View
            style={[
              styles.topGlare,
              { backgroundColor: isDark ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.95)' }
            ]}
          />
        </Animated.View>
      </View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  capsule: {
    position: 'absolute',
    left: 0,
    top: 6,
    zIndex: 0,
    shadowColor: '#0F1115',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 4
  },
  clip: {
    flex: 1,
    borderRadius: 999,
    overflow: 'hidden',
    borderWidth: 1
  },
  rimBorder: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.5
  },
  topGlare: {
    position: 'absolute',
    top: 0,
    left: 10,
    right: 10,
    height: 1.5,
    borderRadius: 1
  }
});
