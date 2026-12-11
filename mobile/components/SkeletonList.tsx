import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import type { ThemePalette } from '../services/theme';

function useReducedMotionFlag(): React.MutableRefObject<boolean> {
  const reducedRef = useRef(false);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) reducedRef.current = enabled;
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return reducedRef;
}

/**
 * Lightweight reduced-motion-safe skeleton card list that never blocks pointer events.
 */
export function SkeletonList({
  count = 4,
  palette
}: {
  count?: number;
  palette: ThemePalette;
}) {
  const pulse = useRef(new Animated.Value(0.65)).current;
  const reducedRef = useReducedMotionFlag();

  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!active || reduced || reducedRef.current) {
          pulse.setValue(0.75);
          return;
        }
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(pulse, {
              toValue: 0.35,
              duration: 650,
              easing: Easing.inOut(Easing.ease),
              useNativeDriver: true
            }),
            Animated.timing(pulse, {
              toValue: 0.85,
              duration: 650,
              easing: Easing.inOut(Easing.ease),
              useNativeDriver: true
            })
          ])
        );
        loop.start();
      })
      .catch(() => {
        pulse.setValue(0.75);
      });

    return () => {
      active = false;
      loop?.stop();
    };
  }, [pulse, reducedRef]);

  return (
    <View pointerEvents="none" style={s.list} accessibilityLabel="Loading content">
      {Array.from({ length: count }).map((_, idx) => (
        <Animated.View
          key={idx}
          style={[
            s.card,
            { backgroundColor: palette.card, borderColor: palette.lineSoft, opacity: pulse }
          ]}
        >
          <View style={[s.badge, { backgroundColor: palette.cardAlt }]} />
          <View style={s.lines}>
            <View style={[s.linePrimary, { backgroundColor: palette.cardAlt }]} />
            <View style={[s.lineSecondary, { backgroundColor: palette.cardAlt }]} />
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

/**
 * Subtle reduced-motion-aware fade/slide transition when switching views.
 */
export function FadeSlideIn({
  transitionKey,
  style,
  children
}: {
  transitionKey: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const opacity = useRef(new Animated.Value(1)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const firstRender = useRef(true);
  const prevKey = useRef(transitionKey);
  const reducedRef = useReducedMotionFlag();

  useLayoutEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      prevKey.current = transitionKey;
      return;
    }
    const previous = prevKey.current;
    prevKey.current = transitionKey;
    if (reducedRef.current || transitionKey === 'dashboard' || previous === 'dashboard') {
      opacity.setValue(1);
      translateY.setValue(0);
      return;
    }
    opacity.setValue(0.88);
    translateY.setValue(4);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 130,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 130,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      })
    ]).start();
  }, [transitionKey, opacity, translateY, reducedRef]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

const s = StyleSheet.create({
  list: { gap: 11 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 18,
    padding: 13
  },
  badge: {
    width: 44,
    height: 48,
    borderRadius: 11
  },
  lines: { flex: 1, gap: 8 },
  linePrimary: { height: 13, width: '76%', borderRadius: 6 },
  lineSecondary: { height: 10, width: '48%', borderRadius: 5 }
});
