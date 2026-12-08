import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { Text } from './Typography';
import { LINK_DOWN_LABEL } from '../services/resources';
import type { ResourceItem } from '../services/resources';
import { getTheme } from '../services/theme';
import type { ThemeMode, ThemePalette } from '../services/theme';

function accentForResource(item: ResourceItem, palette: ThemePalette): { fg: string; bg: string } {
  if (item.disabled) {
    return {
      fg: palette.muted,
      bg: palette.cardAlt
    };
  }
  if (item.section === 'study') {
    if (item.id === 'pyq') return { fg: palette.greenInk, bg: palette.mode === 'dark' ? 'rgba(22, 163, 74, 0.16)' : 'rgba(22, 163, 74, 0.12)' };
    if (item.id === 'syllabus') return { fg: palette.purple, bg: palette.mode === 'dark' ? 'rgba(167, 139, 250, 0.16)' : 'rgba(124, 58, 237, 0.10)' };
    return { fg: palette.accentStrong, bg: palette.bannerBg };
  }
  if (item.section === 'exams') {
    if (item.id === 'result') return { fg: palette.blue, bg: palette.mode === 'dark' ? 'rgba(56, 189, 248, 0.16)' : 'rgba(2, 132, 199, 0.10)' };
    return { fg: palette.accentStrong, bg: palette.bannerBg };
  }
  if (item.id === 'pay-fees') {
    return { fg: palette.greenInk, bg: palette.mode === 'dark' ? 'rgba(22, 163, 74, 0.16)' : 'rgba(22, 163, 74, 0.12)' };
  }
  return { fg: palette.blue, bg: palette.mode === 'dark' ? 'rgba(56, 189, 248, 0.16)' : 'rgba(2, 132, 199, 0.10)' };
}

function ResourceGlyph({ item, color }: { item: ResourceItem; color: string }) {
  switch (item.id) {
    case 'calculator':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Rect x={5} y={3} width={14} height={18} rx={2.5} />
          <Path d="M8 7h8" />
          <Path d="M8.5 11.5h1M12 11.5h1M15.5 11.5h.5M8.5 15h1M12 15h1M15.5 15h.5M8.5 18h1M12 18h4" />
        </Svg>
      );
    case 'notes':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M6 3h9l4 4v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
          <Path d="M14 3v5h5M8.5 12h7M8.5 16h5" />
        </Svg>
      );
    case 'pyq':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Rect x={4} y={4} width={14} height={16} rx={2} />
          <Path d="M8 2h10a2 2 0 0 1 2 2v14" />
          <Path d="M8 9h6M8 13h6M8 17h4" />
        </Svg>
      );
    case 'syllabus':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M8 6h12M8 12h12M8 18h12" />
          <Circle cx={4.5} cy={6} r={1} fill={color} />
          <Circle cx={4.5} cy={12} r={1} fill={color} />
          <Circle cx={4.5} cy={18} r={1} fill={color} />
        </Svg>
      );
    case 'result':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M4 19h16" />
          <Path d="M7 15v-4M12 15V7M17 15v-6" />
        </Svg>
      );
    case 'admit-card':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Rect x={3} y={5} width={18} height={14} rx={2.5} />
          <Circle cx={8.5} cy={11} r={2} />
          <Path d="M5.5 16c.6-1.4 1.7-2 3-2s2.4.6 3 2M14 10h4M14 14h4" />
        </Svg>
      );
    case 'circulars':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M18 8a6 6 0 1 0-12 0c0 7-3 8.5-3 8.5h18S18 15 18 8Z" />
          <Path d="M10.3 20a2 2 0 0 0 3.4 0" />
        </Svg>
      );
    case 'erp-login':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Circle cx={12} cy={12} r={9} />
          <Path d="M3.5 12h17M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
        </Svg>
      );
    case 'pay-fees':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Rect x={3} y={5} width={18} height={14} rx={2.5} />
          <Path d="M3 10h18M7 15h4" />
        </Svg>
      );
    case 'digital-library':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H12v17H4.5A2.5 2.5 0 0 0 2 22V5.5Z" />
          <Path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H12v17h7.5a2.5 2.5 0 0 1 2.5 2V5.5Z" />
        </Svg>
      );
    case 'admission-uptac':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="m2 10 10-5 10 5-10 5-10-5Z" />
          <Path d="M6 12.2V17c0 1.4 2.7 3 6 3s6-1.6 6-3v-4.8" />
          <Path d="M22 10v5" />
        </Svg>
      );
    default:
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92Z" />
        </Svg>
      );
  }
}

function ChevronIcon({ color, rotated = false }: { color: string; rotated?: boolean }) {
  return (
    <View style={rotated ? s.chevronRotated : undefined}>
      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
        <Path d="m9 6 6 6-6 6" />
      </Svg>
    </View>
  );
}

/**
 * Single resource row displaying an icon, title, optional badge, subtitle,
 * chevron, and disabled/link-down fallback action.
 */
const ResourceCard = React.memo(function ResourceCard({
  item,
  theme,
  onPress,
  onOpenExternal,
  expanded = false
}: {
  item: ResourceItem;
  theme: ThemeMode;
  onPress: () => void;
  onOpenExternal?: () => void;
  expanded?: boolean;
}) {
  const palette = getTheme(theme);
  const accent = accentForResource(item, palette);
  const isDisabled = Boolean(item.disabled);
  const subtitleText = isDisabled ? item.disabledReason || LINK_DOWN_LABEL : item.subtitle;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.card,
        {
          backgroundColor: palette.card,
          borderColor: palette.lineSoft
        },
        pressed && !isDisabled && { opacity: 0.82 },
        isDisabled && s.disabledCard
      ]}
    >
      <View style={[s.iconBox, { backgroundColor: accent.bg }]}>
        <ResourceGlyph item={item} color={accent.fg} />
      </View>

      <View style={s.body}>
        <View style={s.titleRow}>
          <Text numberOfLines={1} style={[s.title, { color: palette.text }]}>
            {item.title}
          </Text>
          {item.badge ? (
            <View style={[s.badge, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
              <Text style={[s.badgeText, { color: palette.bannerText }]}>{item.badge}</Text>
            </View>
          ) : null}
        </View>

        <Text
          numberOfLines={2}
          style={[s.subtitle, { color: isDisabled ? palette.danger : palette.muted }]}
        >
          {subtitleText}
        </Text>
      </View>

      {isDisabled && onOpenExternal ? (
        <Pressable
          accessibilityRole="button"
          onPress={onOpenExternal}
          style={({ pressed }) => [
            s.browserPill,
            { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
            pressed && { opacity: 0.78 }
          ]}
        >
          <Text style={[s.browserPillText, { color: palette.text }]}>Open in Browser</Text>
        </Pressable>
      ) : (
        <ChevronIcon color={isDisabled ? palette.faint : palette.muted} rotated={expanded} />
      )}
    </Pressable>
  );
});

export default ResourceCard;

const s = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 13
  },
  disabledCard: {
    opacity: 0.72
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 3
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1
  },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.4
  },
  subtitle: {
    fontSize: 12.5,
    fontWeight: '500',
    lineHeight: 17
  },
  browserPill: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7
  },
  browserPillText: {
    fontSize: 11.5,
    fontWeight: '700'
  },
  chevronRotated: {
    transform: [{ rotate: '90deg' }]
  }
});
