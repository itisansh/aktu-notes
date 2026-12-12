import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import type { ActivityIndicatorProps } from 'react-native';

export default function LoadingIndicator({
  accessibilityLabel = 'Loading', accessible = true, color = '#73777F', size = 'small',
  animating = true, hidesWhenStopped = true, style, ...props
}: ActivityIndicatorProps) {
  const turn = useRef(new Animated.Value(0)).current;
  const [reducedMotion, setReducedMotion] = useState<boolean | null>(null);
  const diameter = typeof size === 'number' ? size : size === 'large' ? 28 : 18;

  useEffect(() => {
    let active = true;
    const update = (enabled: boolean) => { if (active) setReducedMotion(enabled); };
    void AccessibilityInfo.isReduceMotionEnabled().then(update).catch(() => update(true));
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    return () => { active = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    turn.setValue(0);
    if (!animating || reducedMotion !== false) return;
    const loop = Animated.loop(Animated.timing(turn, {
      toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true, isInteraction: false
    }));
    loop.start();
    return () => loop.stop();
  }, [animating, reducedMotion, turn]);

  if (!animating && hidesWhenStopped) return null;
  return <View {...props} accessible={accessible} accessibilityRole="progressbar"
    accessibilityLabel={accessibilityLabel} accessibilityState={{ busy: animating }}
    style={[s.container, style]}>
    <Animated.View style={{
      width: diameter, height: diameter, borderRadius: diameter / 2, borderWidth: 2,
      borderColor: color, borderTopColor: 'transparent', opacity: animating ? 1 : 0.4,
      transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }]
    }} />
  </View>;
}

const s = StyleSheet.create({ container: { alignItems: 'center', justifyContent: 'center' } });
