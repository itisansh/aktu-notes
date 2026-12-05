import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle } from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';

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
    const travelDist = Math.abs(indicatorPos.value - targetPos.value);
    const liquid = Math.min(1, travelDist * 0.95 + dragSpeed.value * 0.65);

    const pressScale = interpolate(pressProgress.value, [0, 1], [1, 1.24], Extrapolation.CLAMP);
    const scaleX = pressScale * (1 + liquid * 0.25);
    const scaleY = pressScale * (1 - liquid * 0.08);

    return {
      width: capsuleW,
      height: capsuleH,
      borderRadius: capsuleH / 2,
      transform: [
        { translateX: centerX - capsuleW / 2 },
        { scaleX },
        { scaleY }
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
        {Platform.OS === 'ios' ? (
          <BlurView intensity={38} tint="light" style={StyleSheet.absoluteFill} />
        ) : null}
        <Animated.View style={[StyleSheet.absoluteFill, frostOverlayStyle]} />
        <Animated.View style={[StyleSheet.absoluteFill, rimStyle]}>
          <LinearGradient
            colors={['rgba(255,255,255,0.52)', 'rgba(255,235,205,0.16)', 'rgba(255,255,255,0.06)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.rimBorder}
          />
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
