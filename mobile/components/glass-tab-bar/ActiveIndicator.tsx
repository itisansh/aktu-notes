import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle } from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import type { ThemeMode } from '../../services/theme';
import {
  BAR_HORIZONTAL_PADDING,
  COLLAPSED_HEIGHT,
  COLLAPSE_WIDTH_RATIO,
  computeCapsuleGeometry,
  computeCapsuleSize,
  EXPANDED_HEIGHT
} from './tab-layout';

export { BAR_HORIZONTAL_PADDING, COLLAPSED_HEIGHT, COLLAPSE_WIDTH_RATIO, EXPANDED_HEIGHT };

interface ActiveIndicatorProps {
  tabCount: number;
  fullBarWidth: SharedValue<number>;
  expandedCenters: SharedValue<number[]>;
  collapsedCenters: SharedValue<number[]>;
  expandedSlotWidth: SharedValue<number>;
  collapsedSlotWidth: SharedValue<number>;
  indicatorPos: SharedValue<number>;
  pressProgress: SharedValue<number>;
  collapseProgress: SharedValue<number>;
  theme: ThemeMode;
}

export const ActiveIndicator = React.memo(function ActiveIndicator({
  tabCount,
  fullBarWidth,
  expandedCenters,
  collapsedCenters,
  expandedSlotWidth,
  collapsedSlotWidth,
  indicatorPos,
  pressProgress,
  collapseProgress,
  theme
}: ActiveIndicatorProps) {
  const isDark = theme === 'dark';

  const boxStyle = useAnimatedStyle(() => {
    const { capsuleW, capsuleH } = computeCapsuleSize({
      tabCount,
      fullBarWidth: fullBarWidth.value,
      collapseProgress: collapseProgress.value,
      expandedSlotWidth: expandedSlotWidth.value,
      collapsedSlotWidth: collapsedSlotWidth.value
    });

    return {
      width: capsuleW,
      height: capsuleH,
      borderRadius: capsuleH / 2
    };
  });

  const transformStyle = useAnimatedStyle(() => {
    const { translateX } = computeCapsuleGeometry({
      pos: indicatorPos.value,
      tabCount,
      fullBarWidth: fullBarWidth.value,
      collapseProgress: collapseProgress.value,
      expandedCenters: expandedCenters.value,
      collapsedCenters: collapsedCenters.value,
      expandedSlotWidth: expandedSlotWidth.value,
      collapsedSlotWidth: collapsedSlotWidth.value
    });

    const pressScale = interpolate(pressProgress.value, [0, 1], [1, 1.09], Extrapolation.CLAMP);

    return {
      transform: [
        { translateX },
        { scaleX: pressScale },
        { scaleY: pressScale }
      ]
    };
  });

  const rimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(pressProgress.value, [0, 1], [0.45, 1], Extrapolation.CLAMP)
  }));

  const frostOverlayStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      pressProgress.value,
      [0, 1],
      [0.85, isDark ? 1 : 0.96],
      Extrapolation.CLAMP
    )
  }));

  return (
    <Animated.View pointerEvents="none" style={[styles.capsule, boxStyle, transformStyle]}>
      <View
        style={[
          styles.clip,
          { borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.9)' }
        ]}
      >
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: isDark ? 'rgba(255,255,255,0.14)' : '#E8EAED' },
            frostOverlayStyle
          ]}
        />
        <Animated.View style={[StyleSheet.absoluteFill, rimStyle]}>
          <View
            style={[
              styles.rimBorder,
              { backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,17,21,0.03)' }
            ]}
          />
          <View
            style={[
              styles.topGlare,
              { backgroundColor: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.95)' }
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
    shadowRadius: 10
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
