import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle } from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';

export const BAR_HORIZONTAL_PADDING = 6;
export const COLLAPSE_WIDTH_RATIO = 0.72;
export const EXPANDED_HEIGHT = 72;
export const COLLAPSED_HEIGHT = 56;

interface ActiveIndicatorProps {
  tabCount: number;
  expandedInnerWidth: SharedValue<number>;
  indicatorPos: SharedValue<number>;
  targetPos: SharedValue<number>;
  pressProgress: SharedValue<number>;
  collapseProgress: SharedValue<number>;
  dragSpeed: SharedValue<number>;
}

export const ActiveIndicator = React.memo(function ActiveIndicator({
  tabCount,
  expandedInnerWidth,
  indicatorPos,
  targetPos,
  pressProgress,
  collapseProgress,
  dragSpeed
}: ActiveIndicatorProps) {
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

    // Removed the "liquid" scaleX/scaleY stretch: it re-computed
    // on every drag frame and made the capsule wobble / lag.
    // A plain spring on position is enough.
    const pressScale = interpolate(pressProgress.value, [0, 1], [1, 1.12], Extrapolation.CLAMP);

    return {
      width: capsuleW,
      height: capsuleH,
      borderRadius: capsuleH / 2,
      transform: [
        { translateX: centerX - capsuleW / 2 },
        { scaleX: pressScale },
        { scaleY: pressScale }
      ]
    };
  });

  const rimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(pressProgress.value, [0, 1], [0.45, 1], Extrapolation.CLAMP)
  }));

  const frostOverlayStyle = useAnimatedStyle(() => ({
    backgroundColor: `rgba(255, 255, 255, ${interpolate(pressProgress.value, [0, 1], [0.18, 0.28], Extrapolation.CLAMP).toFixed(3)})`
  }));

  return (
    <Animated.View pointerEvents="none" style={[styles.capsule, containerStyle]}>
      <View style={styles.clip}>
        <Animated.View style={[StyleSheet.absoluteFill, frostOverlayStyle]} />
        <Animated.View style={[StyleSheet.absoluteFill, rimStyle]}>
          <View style={styles.rimBorder} />
          <View style={styles.topGlare} />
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
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.24,
    shadowRadius: 12,
    elevation: 6
  },
  clip: {
    flex: 1,
    borderRadius: 999,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)'
  },
  rimBorder: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.14)',
    opacity: 0.5
  },
  topGlare: {
    position: 'absolute',
    top: 0,
    left: 10,
    right: 10,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(255,255,255,0.55)'
  }
});
