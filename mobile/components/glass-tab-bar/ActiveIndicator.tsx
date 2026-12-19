import React from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle } from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { getTheme, type ThemeMode } from '../../services/theme';
import {
  BAR_HORIZONTAL_PADDING,
  COLLAPSED_HEIGHT,
  COLLAPSE_WIDTH_RATIO,
  capsuleMotion,
  computeShellWidth,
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
  targetPos: SharedValue<number>;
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
  targetPos,
  pressProgress,
  collapseProgress,
  theme
}: ActiveIndicatorProps) {
  const palette = getTheme(theme);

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
    const { translateX, centerX, capsuleW, capsuleH } = computeCapsuleGeometry({
      pos: Math.max(0, Math.min(tabCount - 1, indicatorPos.value)),
      tabCount,
      fullBarWidth: fullBarWidth.value,
      collapseProgress: collapseProgress.value,
      expandedCenters: expandedCenters.value,
      collapsedCenters: collapsedCenters.value,
      expandedSlotWidth: expandedSlotWidth.value,
      collapsedSlotWidth: collapsedSlotWidth.value
    });

    const { scaleX, scaleY } = capsuleMotion(
      pressProgress.value, targetPos.value - indicatorPos.value, capsuleW, capsuleH, centerX,
      computeShellWidth(fullBarWidth.value, collapseProgress.value)
    );
    return { transform: [{ translateX }, { scaleX }, { scaleY }] };
  });

  const fillStyle = useAnimatedStyle(() => ({
    opacity: interpolate(pressProgress.value, [0, 1], [0.78, 1], Extrapolation.CLAMP)
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.capsule,
        { backgroundColor: palette.mode === 'dark' ? '#474643' : '#E6DED4' },
        boxStyle,
        transformStyle,
        fillStyle
      ]}
    />
  );
});

const styles = StyleSheet.create({
  capsule: { position: 'absolute', left: 0, top: 7, zIndex: 0 }
});
