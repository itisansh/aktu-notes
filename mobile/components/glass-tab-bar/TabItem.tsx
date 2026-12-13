import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../Typography';
import AccountAvatar from '../AccountAvatar';
import type { AvatarId } from '../../services/avatars';
import Animated, { Extrapolation, interpolate, useAnimatedStyle } from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import type { ThemeMode } from '../../services/theme';

export type BuiltinTabIcon = 'home' | 'search' | 'library' | 'profile';

export interface GlassTabConfig {
  key: string;
  label: string;
  icon: BuiltinTabIcon;
  avatarText?: string;
  avatarId?: AvatarId;
  avatarPhoto?: string;
  accessibilityLabel?: string;
}

interface TabItemProps {
  tabRef?: React.Ref<View>;
  onActivate: (index: number) => void;
  onAccountOptions?: () => void;
  onMeasure?: (index: number, x: number, width: number) => void;
  item: GlassTabConfig;
  index: number;
  active: boolean;
  indicatorPos: SharedValue<number>;
  targetPos: SharedValue<number>;
  pressProgress: SharedValue<number>;
  collapseProgress: SharedValue<number>;
  theme: ThemeMode;
}

function TabVector({ name, color, active, cutout }: { name: BuiltinTabIcon; color: string; active: boolean; cutout: string }) {
  if (name === 'home') {
    return (
      <View style={iconStyles.box}>
        <View style={[iconStyles.roof, { borderBottomColor: color }]} />
        <View style={[iconStyles.houseBody, { backgroundColor: active ? color : 'transparent', borderColor: color }]}>
          <View style={[iconStyles.door, { backgroundColor: active ? cutout : color }]} />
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
        <View style={[iconStyles.bookLine, { backgroundColor: active ? cutout : color }]} />
      </View>
    </View>
  );
}

export const TabItem = React.memo(function TabItem({
  tabRef,
  item,
  onActivate,
  onAccountOptions,
  onMeasure,
  index,
  active,
  indicatorPos,
  targetPos,
  pressProgress,
  collapseProgress,
  theme
}: TabItemProps) {
  const isDark = theme === 'dark';

  const containerStyle = useAnimatedStyle(() => {
    const dist = Math.abs(indicatorPos.value - index);
    const proximity = Math.max(0, Math.min(1, 1 - dist / 0.8));
    const travelling = Math.min(1, Math.abs(indicatorPos.value - targetPos.value) * 1.4);

    const collapseIconScale = interpolate(collapseProgress.value, [0, 1], [1, 0.88], Extrapolation.CLAMP);
    const activeLens = 1 + proximity * 0.06;
    const travelLens = 1 + proximity * 0.08 * travelling;
    const holdLens = 1 + proximity * 0.2 * pressProgress.value;

    return {
      opacity: interpolate(proximity + pressProgress.value * proximity, [0, 1], [0.68, 1], Extrapolation.CLAMP),
      transform: [{ scale: collapseIconScale * activeLens * travelLens * holdLens }]
    };
  });

  const labelStyle = useAnimatedStyle(() => {
    const opacity = interpolate(collapseProgress.value, [0, 0.65], [1, 0], Extrapolation.CLAMP);
    const translateY = interpolate(collapseProgress.value, [0, 1], [0, 4], Extrapolation.CLAMP);
    const maxHeight = interpolate(collapseProgress.value, [0, 0.85, 1], [18, 4, 0], Extrapolation.CLAMP);
    const marginTop = interpolate(collapseProgress.value, [0, 0.85, 1], [3, 1, 0], Extrapolation.CLAMP);
    return { opacity, maxHeight, marginTop, transform: [{ translateY }] };
  });

  const iconColor = active
    ? (isDark ? '#FFFFFF' : '#0F1115')
    : (isDark ? 'rgba(244, 244, 246, 0.56)' : '#5B6470');
  const labelColor = active
    ? (isDark ? '#FFFFFF' : '#0F1115')
    : (isDark ? 'rgba(244, 244, 246, 0.56)' : '#5B6470');
  const cutoutColor = isDark ? '#161618' : '#E8EAED';

  return (
    <View
      ref={tabRef}
      collapsable={false}
      accessible
      onLayout={
        onMeasure
          ? (event) => {
              const { x, width } = event.nativeEvent.layout;
              onMeasure(index, x, width);
            }
          : undefined
      }
      onAccessibilityTap={() => onActivate(index)}
      accessibilityActions={[{ name: 'activate', label: item.label }, ...(onAccountOptions ? [{ name: 'account-options', label: 'Account options' }] : [])]}
      onAccessibilityAction={event => {
        if (event.nativeEvent.actionName === 'activate') onActivate(index);
        if (event.nativeEvent.actionName === 'account-options') onAccountOptions?.();
      }}
      accessibilityRole="tab"
      accessibilityLabel={item.accessibilityLabel ?? item.label}
      accessibilityState={{ selected: active }}
      style={styles.slot}
    >
      <Animated.View style={[styles.content, containerStyle]}>
        {item.icon === 'profile' ? (
          <View
            style={[
              styles.avatarCircle,
              { backgroundColor: isDark ? '#2B2B30' : '#0F1115' },
              active && (isDark ? styles.avatarActiveDark : styles.avatarActiveLight)
            ]}
          >
            <AccountAvatar id={item.avatarId} photo={item.avatarPhoto} size={20}
              initial={(item.avatarText || item.label[0] || 'A').toUpperCase()}
              background={isDark ? '#2B2B30' : '#0F1115'} color="#FFFFFF" />
          </View>
        ) : (
          <TabVector name={item.icon} color={iconColor} active={active} cutout={cutoutColor} />
        )}

        <Animated.View style={[styles.labelWrap, labelStyle]}>
          <Text
            numberOfLines={1}
            style={[
              styles.label,
              { color: labelColor, fontWeight: active ? '700' : '500' }
            ]}
          >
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
    justifyContent: 'center'
  },
  labelWrap: {
    overflow: 'hidden',
    alignItems: 'center'
  },
  label: {
    fontSize: 11.5,
    lineHeight: 15
  },
  avatarCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.72)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  avatarActiveLight: {
    borderColor: '#0F1115',
    borderWidth: 2
  },
  avatarActiveDark: {
    borderColor: '#FFFFFF',
    borderWidth: 2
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
