import LoadingIndicator from './LoadingIndicator';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import Action from './Action';
import { Text } from './Typography';
import {
  fetchDeveloperNotices,
  loadCachedDeveloperNotices,
  loadKnownDeveloperNoticeIds,
  loadSeenDeveloperNotices,
  saveKnownDeveloperNoticeIds,
  saveSeenDeveloperNotices
} from '../services/developer-notices';
import type { AppUpdateState } from '../services/app-update';
import {
  isPastRelease,
  githubUpdateUrl,
  detectNewUnseenNoticeIds,
  isSafeDeveloperNoticeUrl,
  isOfficialGithubApkUrl
} from '../services/developer-notices-model';
import type { DeveloperNotice, DeveloperNoticeAction, DeveloperNoticeFeed } from '../services/developer-notices-model';
import { playNotificationSound } from '../services/notification-sound';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';

function tagStyle(tag: string, isDark: boolean, palette: ReturnType<typeof getTheme>) {
  if (tag === 'Update') {
    return {
      bg: isDark ? 'rgba(96, 165, 250, 0.16)' : 'rgba(37, 99, 235, 0.10)',
      border: isDark ? 'rgba(96, 165, 250, 0.30)' : 'rgba(37, 99, 235, 0.22)',
      text: isDark ? '#60A5FA' : '#2563EB'
    };
  }
  if (tag === 'Notes') {
    return {
      bg: isDark ? 'rgba(251, 191, 36, 0.14)' : 'rgba(217, 119, 6, 0.11)',
      border: isDark ? 'rgba(251, 191, 36, 0.28)' : 'rgba(217, 119, 6, 0.22)',
      text: isDark ? '#FBBF24' : '#D97706'
    };
  }
  if (tag === 'Fix') {
    return {
      bg: isDark ? 'rgba(74, 222, 128, 0.15)' : 'rgba(22, 163, 74, 0.10)',
      border: isDark ? 'rgba(74, 222, 128, 0.28)' : 'rgba(22, 163, 74, 0.22)',
      text: isDark ? '#4ADE80' : '#16A34A'
    };
  }
  if (tag === 'Alert') {
    return {
      bg: isDark ? 'rgba(248, 113, 113, 0.16)' : 'rgba(220, 38, 38, 0.10)',
      border: isDark ? 'rgba(248, 113, 113, 0.30)' : 'rgba(220, 38, 38, 0.22)',
      text: isDark ? '#F87171' : '#DC2626'
    };
  }
  return { bg: palette.cardAlt, border: palette.lineSoft, text: palette.text };
}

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

export interface ReleasePanelProps {
  installedVersion: string;
  update?: Exclude<AppUpdateState, { status: 'up-to-date' }> | null;
  onOpenUpdate?: () => void;
  onCheckForUpdates?: (manual?: boolean, force?: boolean) => Promise<void>;
}

export function useDeveloperNotifications({
  theme,
  online,
  expanded,
  installedVersion,
  update,
  onOpenUpdate,
  onCheckForUpdates,
  onLatestChange
}: ReleasePanelProps & {
  theme: ThemeMode;
  online: boolean;
  expanded: boolean;
  onLatestChange?: (info: { latest: DeveloperNotice | null; unreadCount: number }) => void;
}) {
  const palette = getTheme(theme);
  const [feed, setFeed] = useState<DeveloperNoticeFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tagFilter, setTagFilter] = useState('All');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [seen, setSeen] = useState<string[] | null>(null);
  const announced = useRef(new Set<string>());
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (refreshTimer.current) {
      clearTimeout(refreshTimer.current);
      refreshTimer.current = null;
    }
  }, []);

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

        const freshIds = detectNewUnseenNoticeIds(
          next.items.filter(item => !isPastRelease(item, installedVersion)), knownIds, seenIds
        )
          .filter(id => !announced.current.has(id));
        if (freshIds.length > 0) {
          freshIds.forEach(id => announced.current.add(id));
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
      if (active) {
        setLoading(false);
        if (refreshTimer.current) {
          clearTimeout(refreshTimer.current);
          refreshTimer.current = null;
        }
        setRefreshing(false);
      }
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [online, revision, installedVersion]);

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

  const unreadItems = seen === null ? [] : (feed?.items || []).filter((item) => !seen.includes(item.id) && !isPastRelease(item, installedVersion));

  useEffect(() => {
    onLatestChange?.({
      latest: unreadItems[0] ?? feed?.items[0] ?? null,
      unreadCount: unreadItems.length
    });
  }, [feed, seen, unreadItems.length, onLatestChange]);

  useEffect(() => {
    if (!expanded || !online) return;
    setRevision(v => v + 1);
    void onCheckForUpdates?.(false);
  }, [expanded, online, onCheckForUpdates]);

  useEffect(() => {
    if (!expanded || !feed || seen === null) return;
    const ids = feed.items.map((item) => item.id);
    if (ids.every((id) => seen.includes(id))) return;
    const merged = Array.from(new Set([...ids, ...seen])).slice(0, 100);
    setSeen(merged);
    void saveSeenDeveloperNotices(merged);
  }, [expanded, feed, seen]);

  const showDownload = (tagFilter === 'All' || tagFilter === 'Update') &&
    onOpenUpdate && githubUpdateUrl(installedVersion, update);
  const report = showDownload === 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.3/aktu-notes-v1.0.3.apk'
    ? feed?.items.find(item =>
        item.id === 'aktu-cse-all-years-v103' &&
        isSafeDeveloperNoticeUrl(item.url) &&
        item.url!.startsWith('https://www.virustotal.com/gui/file/')
      )?.url
    : undefined;
  const items = (feed?.items || []).filter((item) => tagFilter === 'All' || item.tag === tagFilter);

  return { unreadCount: unreadItems.length, content: expanded ? (
    <>
      <View style={[s.statusStrip, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
        <View style={[s.statusDot, { backgroundColor: palette.accent }]} />
        <Text style={[s.statusHost, { color: palette.bannerText }]}>AKTU Notes</Text>
        <Text style={[s.meta, { color: palette.muted, flex: 1 }]} numberOfLines={1}>
          {feed?.stale ? 'Cached · Pull down to refresh' : 'Direct updates · Pull down to refresh'}
        </Text>
      </View>
      <View style={s.filterRow}>
        {(['All', 'Update', 'Notes', 'Fix', 'Alert'] as const).map((value) => {
          const active = tagFilter === value;
          return (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                void Haptics.selectionAsync().catch(() => {});
                setTagFilter(value);
              }}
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

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.list}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              if (!online) return;
              if (refreshTimer.current) clearTimeout(refreshTimer.current);
              setRefreshing(true);
              refreshTimer.current = setTimeout(() => {
                refreshTimer.current = null;
                setRefreshing(false);
              }, 12000);
              setRevision(v => v + 1);
              void onCheckForUpdates?.(false, true);
            }}
            tintColor={palette.accent}
            colors={[palette.accent]}
          />
        }
      >
        {loading && !feed && <LoadingIndicator color={palette.accentStrong} />}
        {showDownload && update && onOpenUpdate && (
          <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <Text style={[s.title, { color: palette.text }]}>AKTU Notes v{update.latestVersion} is available</Text>
            <Text style={[s.bodyText, { color: palette.muted }]}>Installed v{installedVersion}</Text>
            {update.releaseNotes && <Text style={[s.bodyText, { color: palette.muted }]}>{update.releaseNotes}</Text>}
            <Action label="Download APK from GitHub" shape="pill" theme={theme} onPress={onOpenUpdate} />
            {report?.startsWith('https://www.virustotal.com/gui/file/') && (
              <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(report).catch(() => {})}
                style={[s.linkBtn, { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft }]}>
                <Text style={[s.linkText, { color: palette.text }]}>View VirusTotal report ↗</Text>
              </Pressable>
            )}
          </View>
        )}
        {items.map((item) => {
          const ts = tagStyle(item.tag, theme === 'dark', palette);
          const actions: DeveloperNoticeAction[] = (item.actions || []).filter((action) => {
            if (!isSafeDeveloperNoticeUrl(action.url)) return false;
            if (/\.apk(?:[?#]|$)/i.test(action.url)) return isOfficialGithubApkUrl(action.url);
            return true;
          });
          return (
            <View
              key={item.id}
              style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}
            >
              <View style={s.cardTop}>
                <View style={[s.tagPill, { backgroundColor: ts.bg, borderColor: ts.border }]}>
                  <Text style={[s.tagText, { color: ts.text }]}>{isPastRelease(item, installedVersion) ? 'HISTORY' : item.tag.toUpperCase()}</Text>
                </View>
                <Text style={[s.meta, { color: palette.muted }]}>{formatNoticeDate(item.createdAt)}</Text>
              </View>
              <Text style={[s.title, { color: palette.text }]}>{item.title}</Text>
              <Text style={[s.bodyText, { color: palette.muted }]}>{item.body}</Text>
              {actions.length > 0 ? (
                <View style={s.actionsRow}>
                  {actions.map((action, index) => {
                    const isPrimary = isOfficialGithubApkUrl(action.url);
                    const label = /↗\s*$/.test(action.label) ? action.label : `${action.label} ↗`;
                    return (
                      <Pressable
                        key={`${item.id}-${index}-${action.url}`}
                        accessibilityRole="link"
                        onPress={() => void Linking.openURL(action.url).catch(() => {})}
                        style={({ pressed }) => [
                          s.linkBtn,
                          isPrimary
                            ? { backgroundColor: palette.ink, borderColor: palette.ink }
                            : { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
                          pressed && { opacity: 0.78 }
                        ]}
                      >
                        <Text style={[s.linkText, { color: isPrimary ? palette.inkText : palette.text }]}>
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : (
                item.url && isSafeDeveloperNoticeUrl(item.url) && !/\.apk(?:[?#]|$)/i.test(item.url) && (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => void Linking.openURL(item.url!).catch(() => {})}
                    style={({ pressed }) => [
                      s.linkBtn,
                      { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
                      pressed && { opacity: 0.78 }
                    ]}
                  >
                    <Text style={[s.linkText, { color: palette.text }]}>
                      {item.url.startsWith('https://www.virustotal.com/gui/file/') ? 'View VirusTotal report ↗' : 'Open link ↗'}
                    </Text>
                  </Pressable>
                )
              )}
            </View>
          );
        })}
        {!items.length && !showDownload && !loading && (
          <View style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
            <Text style={[s.bodyText, { color: palette.muted }]}>
              {error || 'No developer notifications in this category yet.'}
            </Text>
          </View>
        )}
      </ScrollView>

      {!!error && !loading && (
        <View style={[s.retryRow, { borderTopColor: palette.lineSoft }]}>
          {items.length > 0 && (
            <Text style={[s.meta, { color: palette.muted, flex: 1 }]}>{error}</Text>
          )}
          <Action
            label="Retry"
            secondary
            disabled={!online || loading}
            theme={theme}
            onPress={() => setRevision((v) => v + 1)}
          />
        </View>
      )}
    </>
  ) : null };
}
const s = StyleSheet.create({
  statusStrip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusHost: { fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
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
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  linkBtn: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7
  },
  linkText: { fontSize: 12.5, fontWeight: '700' },
  retryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    paddingBottom: 4
  }
});
