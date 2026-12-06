import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Text } from '../Typography';
import Animated, { Extrapolation, interpolate, useAnimatedStyle } from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';

export type BuiltinTabIcon = 'home' | 'search' | 'library' | 'profile';

export interface GlassTabConfig {
  key: string;
  label: string;
  icon?: BuiltinTabIcon;
  avatarText?: string;
  avatarUri?: string;
  accessibilityLabel?: string;
  renderIcon?: (props: { active: boolean; color: string; size: number }) => React.ReactNode;
}

interface TabItemProps {
  onActivate: () => void;
  item: GlassTabConfig;
  index: number;
  active: boolean;
  indicatorPos: SharedValue<number>;
  targetPos: SharedValue<number>;
  pressProgress: SharedValue<number>;
  collapseProgress: SharedValue<number>;
}

function TabVector({ name, color, active }: { name: BuiltinTabIcon; color: string; active: boolean }) {
  if (name === 'home') {
    return (
      <View style={iconStyles.box}>
        <View style={[iconStyles.roof, { borderBottomColor: color }]} />
        <View style={[iconStyles.houseBody, { backgroundColor: active ? color : 'transparent', borderColor: color }]}>
          <View style={[iconStyles.door, { backgroundColor: active ? '#FFFFFF' : color }]} />
        </View>
      </View>
    );
  }
  if (name === 'search') {
    return (
      <View style={iconStyles.box}>
        <View style={[iconStyles.glassRing, { borderColor: color, borderWidth: active ? 2.6 : 2.1 }]} />
        <View style={[iconStyles.glassHandle, { backgroundColor: color }]} />
      </View>
    );
  }
  return (
    <View style={iconStyles.box}>
      <View style={[iconStyles.bookTop, { borderColor: color }]} />
      <View style={[iconStyles.bookMain, { backgroundColor: active ? color : 'transparent', borderColor: color }]}>
        <View style={[iconStyles.bookLine, { backgroundColor: active ? '#FFFFFF' : color }]} />
      </View>
    </View>
  );
}

export const TabItem = React.memo(function TabItem({
  item,
  onActivate,
  index,
  active,
  indicatorPos,
  targetPos,
  pressProgress,
  collapseProgress
}: TabItemProps) {
  const containerStyle = useAnimatedStyle(() => {
    const dist = Math.abs(indicatorPos.value - index);
    const proximity = Math.max(0, Math.min(1, 1 - dist / 0.8));
    const travelling = Math.min(1, Math.abs(indicatorPos.value - targetPos.value) * 1.4);

    const collapseIconScale = interpolate(collapseProgress.value, [0, 1], [1, 0.88], Extrapolation.CLAMP);
    const activeLift = active ? 1.06 : 1;
    const travelLens = 1 + proximity * 0.1 * travelling;
    const holdLens = 1 + proximity * 0.25 * pressProgress.value;

    return {
      opacity: interpolate(proximity + (active ? 0.5 : 0) + pressProgress.value * proximity, [0, 1], [0.6, 1], Extrapolation.CLAMP),
      transform: [{ scale: collapseIconScale * activeLift * travelLens * holdLens }]
    };
  });

  const labelStyle = useAnimatedStyle(() => {
    const opacity = interpolate(collapseProgress.value, [0, 0.65], [1, 0], Extrapolation.CLAMP);
    const translateY = interpolate(collapseProgress.value, [0, 1], [0, 4], Extrapolation.CLAMP);
    const maxHeight = interpolate(collapseProgress.value, [0, 0.85, 1], [18, 4, 0], Extrapolation.CLAMP);
    return { opacity, maxHeight, transform: [{ translateY }] };
  });

  const color = active ? '#17191C' : '#6B7280';

  return (
    <View
      accessible
      onAccessibilityTap={onActivate}
      accessibilityActions={[{ name: 'activate', label: item.label }]}
      onAccessibilityAction={event => { if (event.nativeEvent.actionName === 'activate') onActivate(); }}
      accessibilityRole="tab"
      accessibilityLabel={item.accessibilityLabel ?? item.label}
      accessibilityState={{ selected: active }}
      style={styles.slot}
    >
      <Animated.View style={[styles.content, containerStyle]}>
        {item.avatarUri ? (
          <Image source={{ uri: item.avatarUri }} style={[styles.avatarImg, active && styles.avatarActive]} />
        ) : item.avatarText || item.icon === 'profile' ? (
          <View style={[styles.avatarCircle, active && styles.avatarActive]}>
            <Text style={styles.avatarText}>{(item.avatarText || item.label[0] || 'U').toUpperCase()}</Text>
          </View>
        ) : item.renderIcon ? (
          item.renderIcon({ active, color, size: 24 })
        ) : (
          <TabVector name={item.icon ?? 'home'} color={color} active={active} />
        )}

        <Animated.View style={[styles.labelWrap, labelStyle]}>
          <Text numberOfLines={1} style={[styles.label, active ? styles.labelActive : styles.labelInactive]}>
            {item.label}
          </Text>
        </Animated.View>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  slot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3
  },
  labelWrap: {
    overflow: 'hidden',
    alignItems: 'center'
  },
  label: {
    fontSize: 12,
    lineHeight: 15
  },
  labelInactive: {
    color: '#D1D5DB',
    fontWeight: '400'
  },
  labelActive: {
    color: '#FFFFFF',
    fontWeight: '700'
  },
  avatarCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#D97706',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  avatarImg: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.75)'
  },
  avatarActive: {
    borderColor: '#FFFFFF',
    borderWidth: 2
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800'
  }
});

const iconStyles = StyleSheet.create({
  box: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center'
  },
  roof: {
    width: 0,
    height: 0,
    borderLeftWidth: 10,
    borderRightWidth: 10,
    borderBottomWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent'
  },
  houseBody: {
    width: 14,
    height: 10,
    borderWidth: 1.8,
    borderTopWidth: 0,
    borderBottomLeftRadius: 2.5,
    borderBottomRightRadius: 2.5,
    alignItems: 'center',
    justifyContent: 'flex-end'
  },
  door: {
    width: 4,
    height: 5,
    borderTopLeftRadius: 1.5,
    borderTopRightRadius: 1.5
  },
  glassRing: {
    width: 15,
    height: 15,
    borderRadius: 7.5,
    transform: [{ translateX: -1.5 }, { translateY: -1.5 }]
  },
  glassHandle: {
    position: 'absolute',
    width: 7,
    height: 2.4,
    borderRadius: 1.2,
    right: 2.5,
    bottom: 4,
    transform: [{ rotate: '45deg' }]
  },
  bookTop: {
    width: 14,
    height: 4,
    borderWidth: 1.8,
    borderBottomWidth: 0,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3
  },
  bookMain: {
    width: 18,
    height: 13,
    borderWidth: 1.8,
    borderRadius: 3,
    alignItems: 'center',
    justifyContent: 'center'
  },
  bookLine: {
    width: 8,
    height: 2,
    borderRadius: 1
  }
});
