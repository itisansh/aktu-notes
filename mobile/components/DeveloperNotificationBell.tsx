import React, { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import Action from './Action';
import { BackIcon } from './StudyArtwork';
import { Text } from './Typography';
import {
  fetchDeveloperNotices,
  loadCachedDeveloperNotices,
  loadKnownDeveloperNoticeIds,
  loadSeenDeveloperNotices,
  saveKnownDeveloperNoticeIds,
  saveSeenDeveloperNotices
} from '../services/developer-notices';
import { detectNewUnseenNoticeIds, isSafeDeveloperNoticeUrl } from '../services/developer-notices-model';
import type { DeveloperNotice, DeveloperNoticeFeed } from '../services/developer-notices-model';
import { playNotificationSound } from '../services/notification-sound';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';

function formatNoticeDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export default function DeveloperNotificationBell({
  theme,
  online,
  openTriggerRef,
  showLabel = false,
  onLatestChange
}: {
  theme: ThemeMode;
  online: boolean;
  openTriggerRef?: React.MutableRefObject<(() => void) | null>;
  showLabel?: boolean;
  onLatestChange?: (info: { latest: DeveloperNotice | null; unreadCount: number }) => void;
}) {
  const palette = getTheme(theme);
  const [feed, setFeed] = useState<DeveloperNoticeFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [tagFilter, setTagFilter] = useState('All');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [seen, setSeen] = useState<string[] | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    void (async () => {
      const [cached, knownIds, seenIds] = await Promise.all([
        loadCachedDeveloperNotices(),
        loadKnownDeveloperNoticeIds(),
        loadSeenDeveloperNotices()
      ]);
      if (!active) return;
      if (cached) setFeed(cached);
      setSeen((prev) => prev ?? seenIds);

      if (!online) {
        setFeed((prev) => (prev ? { ...prev, stale: true } : null));
        return;
      }

      try {
        const next = await fetchDeveloperNotices(controller.signal);
        if (!active) return;
        setFeed(next);
        setError('');

        const freshIds = detectNewUnseenNoticeIds(next.items, knownIds, seenIds);
        if (freshIds.length > 0) {
          const mergedKnown = Array.from(new Set([...next.items.map((i) => i.id), ...knownIds])).slice(0, 100);
          void saveKnownDeveloperNoticeIds(mergedKnown);
          void playNotificationSound();
        }
      } catch {
        if (active) {
          setFeed((prev) => (prev ? { ...prev, stale: true } : null));
          setError('Could not load developer updates right now.');
        }
      }
    })().finally(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [online, revision]);

  useEffect(() => {
    if (!online) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') setRevision((v) => v + 1);
    }, 300000);
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') setRevision((v) => v + 1);
    });
    return () => {
      clearInterval(timer);
      listener.remove();
    };
  }, [online]);

  const unreadItems = seen === null ? [] : (feed?.items || []).filter((item) => !seen.includes(item.id));
  const unread = unreadItems.length > 0;

  useEffect(() => {
    onLatestChange?.({
      latest: feed?.items[0] ?? null,
      unreadCount: unreadItems.length
    });
  }, [feed, unreadItems.length, onLatestChange]);

  function openInbox() {
    if (unread) {
      void playNotificationSound();
    }
    setExpanded(true);
    if (feed?.items?.length && seen !== null) {
      const merged = Array.from(new Set([...seen, ...feed.items.map((item) => item.id)])).slice(0, 100);
      if (merged.length !== seen.length) {
        setSeen(merged);
        void saveSeenDeveloperNotices(merged);
      }
    }
    if (online) setRevision((v) => v + 1);
  }

  if (openTriggerRef) openTriggerRef.current = openInbox;

  useEffect(() => {
    if (!expanded || !feed || seen === null) return;
    const ids = feed.items.map((item) => item.id);
    if (ids.every((id) => seen.includes(id))) return;
    const merged = Array.from(new Set([...seen, ...ids])).slice(0, 100);
    setSeen(merged);
    void saveSeenDeveloperNotices(merged);
  }, [expanded, feed, seen]);

  const items = (feed?.items || []).filter((item) => tagFilter === 'All' || item.tag === tagFilter);

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={unread ? 'Developer Notifications, new messages' : 'Developer Notifications'}
        onPress={openInbox}
        style={({ pressed }) => [
          showLabel ? s.bellLabeled : s.bell,
          {
            backgroundColor: palette.card,
            borderColor: unread ? palette.accentStrong : palette.lineSoft
          },
          pressed && { opacity: 0.78 }
        ]}
      >
        <View style={s.bellIconWrap}>
          <Svg
            width={19}
            height={19}
            viewBox="0 0 24 24"
            fill="none"
            stroke={palette.text}
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
          </Svg>
          {unread && <View style={[s.unreadDot, { borderColor: palette.card }]} />}
        </View>
        {showLabel && (
          <Text style={[s.bellLabelText, { color: palette.text }]} numberOfLines={1}>
            Dev
          </Text>
        )}
      </Pressable>

      <Modal visible={expanded} animationType="slide" onRequestClose={() => setExpanded(false)}>
        <SafeAreaView style={[s.root, { backgroundColor: palette.panel }]}>
          <View style={s.headerRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={6}
              onPress={() => setExpanded(false)}
              style={({ pressed }) => [
                s.backIconBtn,
                { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
                pressed && { opacity: 0.72 }
              ]}
            >
              <BackIcon color={palette.text} size={20} />
            </Pressable>
            <View style={s.grow}>
              <Text style={[s.heading, { color: palette.text }]}>Developer Notifications</Text>
              <Text style={[s.meta, { color: palette.muted }]}>Direct updates from Ansh &amp; Aditya</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Test notification chime"
              onPress={() => void playNotificationSound()}
              style={({ pressed }) => [
                s.soundBtn,
                { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
                pressed && { opacity: 0.72 }
              ]}
            >
              <Text style={[s.soundBtnText, { color: palette.text }]}>Sound</Text>
            </Pressable>
          </View>

          <View style={s.filterRow}>
            {(['All', 'Update', 'Notes', 'Fix', 'Alert'] as const).map((value) => {
              const active = tagFilter === value;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => setTagFilter(value)}
                  style={[
                    s.filter,
                    {
                      backgroundColor: active ? palette.ink : palette.card,
                      borderColor: active ? palette.ink : palette.lineSoft
                    }
                  ]}
                >
                  <Text style={[s.filterText, { color: active ? palette.inkText : palette.muted }]}>{value}</Text>
                </Pressable>
              );
            })}
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.list}>
            {loading && <ActivityIndicator color={palette.accentStrong} />}
            {items.map((item) => (
              <View
                key={item.id}
                style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}
              >
                <View style={s.cardTop}>
                  <View style={[s.tagPill, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
                    <Text style={[s.tagText, { color: palette.text }]}>{item.tag.toUpperCase()}</Text>
                  </View>
                  <Text style={[s.meta, { color: palette.muted }]}>{formatNoticeDate(item.createdAt)}</Text>
                </View>
                <Text style={[s.title, { color: palette.text }]}>{item.title}</Text>
                <Text style={[s.bodyText, { color: palette.muted }]}>{item.body}</Text>
                {item.url && isSafeDeveloperNoticeUrl(item.url) && (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => void Linking.openURL(item.url!).catch(() => {})}
                    style={({ pressed }) => [
                      s.linkBtn,
                      { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
                      pressed && { opacity: 0.78 }
                    ]}
                  >
                    <Text style={[s.linkText, { color: palette.text }]}>Open link ↗</Text>
                  </Pressable>
                )}
              </View>
            ))}
            {!items.length && !loading && (
              <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
                <Text style={[s.bodyText, { color: palette.muted }]}>
                  {error || 'No developer notifications in this category yet.'}
                </Text>
              </View>
            )}
          </ScrollView>

          <View style={s.footerRow}>
            <Action
              label="Refresh"
              secondary
              disabled={!online || loading}
              theme={theme}
              onPress={() => setRevision((v) => v + 1)}
            />
          </View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  bell: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  bellLabeled: {
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  bellIconWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  unreadDot: {
    position: 'absolute',
    top: -3,
    right: -4,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#EF4444',
    borderWidth: 2
  },
  bellLabelText: { fontSize: 12.5, fontWeight: '700' },
  root: { flex: 1, padding: 18, gap: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1, minWidth: 0 },
  backIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  soundBtn: {
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 11,
    alignItems: 'center',
    justifyContent: 'center'
  },
  soundBtnText: { fontSize: 12, fontWeight: '700' },
  heading: { fontSize: 18, fontWeight: '800' },
  meta: { fontSize: 11.5, fontWeight: '500' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filter: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 7 },
  filterText: { fontSize: 12.5, fontWeight: '700' },
  list: { gap: 10, paddingBottom: 16 },
  card: { padding: 15, borderWidth: 1, borderRadius: 18, gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  tagPill: { borderWidth: 1, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 3 },
  tagText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  title: { fontSize: 15, fontWeight: '700', lineHeight: 21 },
  bodyText: { fontSize: 13.5, lineHeight: 20 },
  linkBtn: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7
  },
  linkText: { fontSize: 12.5, fontWeight: '700' },
  footerRow: { flexDirection: 'row', justifyContent: 'flex-end' }
});
