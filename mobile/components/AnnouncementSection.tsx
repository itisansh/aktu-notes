import LoadingIndicator from './LoadingIndicator';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import Action from './Action';
import { openExternalResourceUrl } from '../screens/ResourceWebViewScreen';
import { Text } from './Typography';
import { fetchAnnouncements, loadCachedAnnouncements, loadSeenAnnouncements, saveSeenAnnouncements } from '../services/announcements';
import { isAnnouncementUrl, OFFICIAL_CIRCULARS_URL } from '../services/announcements-model';
import type { AnnouncementFeed } from '../services/announcements-model';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';

function formatStatusTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

function formatNoticeDay(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!match) return iso;
  try {
    const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return dt.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  } catch {
    return iso;
  }
}

function categoryStyle(category: string, isDark: boolean, palette: ReturnType<typeof getTheme>) {
  if (category === 'Exams') {
    return {
      bg: isDark ? 'rgba(251, 191, 36, 0.14)' : 'rgba(217, 119, 6, 0.11)',
      text: isDark ? '#FBBF24' : '#D97706'
    };
  }
  if (category === 'Results') {
    return {
      bg: isDark ? 'rgba(96, 165, 250, 0.16)' : 'rgba(37, 99, 235, 0.10)',
      text: isDark ? '#60A5FA' : '#2563EB'
    };
  }
  return { bg: palette.cardAlt, text: palette.muted };
}

export function useAnnouncementSection({
  theme,
  online,
  expanded,
  onLatestItem
}: {
  theme: ThemeMode;
  online: boolean;
  expanded: boolean;
  onLatestItem?: (item: AnnouncementFeed['items'][number] | null) => void;
}) {
  const palette = getTheme(theme);
  const [feed, setFeed] = useState<AnnouncementFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [category, setCategory] = useState('All');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  // undefined while reading SQLite, null until the first non-empty feed.
  const [seen, setSeen] = useState<string[] | null | undefined>(undefined);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    void (async () => {
      const cached = await loadCachedAnnouncements();
      if (!active) return;
      if (cached) setFeed(cached);
      if (!online) { setFeed(prev => prev ? { ...prev, stale: true } : null); return; }
      try {
        const next = await fetchAnnouncements(controller.signal);
        if (active) { setFeed(next); setError(''); }
      } catch {
        if (active) { setFeed(prev => prev ? { ...prev, stale: true } : null); setError('Unable to refresh right now. Try again or open official circulars.'); }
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
    return () => { active = false; controller.abort(); };
  }, [online, revision]);
  useEffect(() => () => {
    if (refreshTimer.current) {
      clearTimeout(refreshTimer.current);
      refreshTimer.current = null;
    }
  }, []);
  useEffect(() => {
    let active = true;
    void loadSeenAnnouncements().then(ids => { if (active) setSeen(ids); }).catch(() => { if (active) setSeen(null); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!online) return;
    const timer = setInterval(() => { if (AppState.currentState === 'active') setRevision(v => v + 1); }, 300000);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') setRevision(v => v + 1); });
    return () => { clearInterval(timer); listener.remove(); };
  }, [online]);
  const unreadCount = seen === undefined || !feed ? 0
    : seen === null ? Math.min(1, feed.items.length)
    : feed.items.filter(item => !seen.includes(item.id)).length;
  useEffect(() => {
    if (expanded && online) setRevision(v => v + 1);
  }, [expanded, online]);
  useEffect(() => {
    if (!feed?.items.length || seen === undefined) return;
    const ids = feed.items.map(item => item.id);
    if (seen === null) {
      // The API returns newest first. Seed once, even if the user never opens the tab.
      const initial = expanded ? ids : ids.slice(1);
      setSeen(initial);
      void saveSeenAnnouncements(initial).catch(() => {});
      return;
    }
    if (!expanded) return;
    if (ids.every(id => seen.includes(id))) return;
    const merged = Array.from(new Set([...ids, ...seen])).slice(0, 200);
    setSeen(merged);
    void saveSeenAnnouncements(merged).catch(() => {});
  }, [expanded, feed, seen]);

  useEffect(() => {
    if (feed) onLatestItem?.(feed.items[0] ?? null);
  }, [feed, onLatestItem]);


  async function open(url: string) {
    if (url !== OFFICIAL_CIRCULARS_URL && !isAnnouncementUrl(url)) return;
    const opened = await openExternalResourceUrl(url, palette);
    if (!opened) setError('Could not open the official notice. Try the circulars page.');
  }
  const isDark = theme === 'dark';
  const items = (feed?.items || []).filter(item => category === 'All' || item.category === category);
  const list = () => (
    <View style={s.list}>
      {items.map(item => {
        const cat = categoryStyle(item.category, isDark, palette);
        return (
          <Pressable
            key={item.id}
            accessibilityRole="link"
            accessibilityLabel={item.title + '. Open official notice'}
            onPress={() => void open(item.url)}
            style={({ pressed }) => [
              s.card,
              { backgroundColor: palette.card, borderColor: palette.lineSoft },
              pressed && { opacity: 0.84, transform: [{ scale: 0.99 }] }
            ]}
          >
            <View style={s.cardMetaRow}>
              <View style={[s.categoryPill, { backgroundColor: cat.bg }]}>
                <Text style={[s.categoryText, { color: cat.text }]}>{item.category.toUpperCase()}</Text>
              </View>
              <Text style={[s.meta, { color: palette.muted }]}>{formatNoticeDay(item.publishedAt)}</Text>
              <Text style={[s.meta, { color: palette.muted }]}>· {item.department || 'AKTU'}</Text>
              <Text style={[s.pdfHint, { color: palette.accentStrong }]}>PDF ↗</Text>
            </View>
            <Text style={[s.title, { color: palette.text }]}>{item.title}</Text>
          </Pressable>
        );
      })}
      {!items.length && !loading && !error && <Text style={{ color: palette.muted }}>{online ? 'No official AKTU announcements to show yet.' : 'Connect to check official AKTU announcements.'}</Text>}
    </View>
  );
  const statusText = feed?.lastUpdated
    ? formatStatusTime(feed.lastUpdated) + (feed.stale ? ' · Cached' : '')
    : 'Live circulars · aktu.ac.in';
  return { unreadCount, content: expanded ? (
    <>
      <View style={[s.statusStrip, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
        <View style={[s.statusDot, { backgroundColor: palette.accent }]} />
        <Text style={[s.statusHost, { color: palette.bannerText }]}>aktu.ac.in</Text>
        <Text style={[s.meta, { color: palette.muted, flex: 1 }]} numberOfLines={1}>{statusText}</Text>
      </View>
      <View style={s.filterRow}>
        {['All','Exams','Results','General'].map(value => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: category === value }}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => {});
              setCategory(value);
            }}
            style={[
              s.filter,
              {
                backgroundColor: category === value ? palette.ink : palette.card,
                borderColor: category === value ? palette.ink : palette.lineSoft
              }
            ]}
          >
            <Text style={[s.filterText, { color: category === value ? palette.inkText : palette.muted }]}>{value}</Text>
          </Pressable>
        ))}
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
            }}
            tintColor={palette.accent}
            colors={[palette.accent]}
          />
        }
      >
        {loading && !feed && <LoadingIndicator color={palette.accentStrong} />}
        {list()}
      </ScrollView>
      {!!error && (
        <View style={s.errorRow}>
          <Text style={[s.meta, { color: palette.muted, flex: 1 }]}>{error}</Text>
          <Action
            label="Retry"
            disabled={!online || loading}
            secondary
            theme={theme}
            onPress={() => setRevision(value => value + 1)}
          />
        </View>
      )}
      <View style={[s.footerBar, { borderTopColor: palette.lineSoft }]}>
        <Action
          label="Open official aktu.ac.in circulars ↗"
          secondary
          theme={theme}
          onPress={() => void open(OFFICIAL_CIRCULARS_URL)}
        />
      </View>
    </>
  ) : null };
}
const s = StyleSheet.create({
  statusStrip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusHost: { fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  list: { gap: 10, paddingBottom: 12 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  errorRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  footerBar: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, paddingBottom: 4 },
  cardMetaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  categoryPill: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  categoryText: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.5 },
  pdfHint: { marginLeft: 'auto', fontSize: 10.5, fontWeight: '800' },
  meta: { fontSize: 11, lineHeight: 16 },
  title: { fontSize: 14, lineHeight: 20, fontWeight: '700' }, card: { padding: 14, borderWidth: 1, borderRadius: 18, gap: 8 },
  filter: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  filterText: { fontSize: 12.5, fontWeight: '700' }
});
