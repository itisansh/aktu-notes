import LoadingIndicator from './LoadingIndicator';
import React, { useEffect, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Action from './Action';
import { openExternalResourceUrl } from '../screens/ResourceWebViewScreen';
import { Text } from './Typography';
import { fetchAnnouncements, loadCachedAnnouncements, loadSeenAnnouncements, saveSeenAnnouncements } from '../services/announcements';
import { isAnnouncementUrl, OFFICIAL_CIRCULARS_URL } from '../services/announcements-model';
import type { AnnouncementFeed } from '../services/announcements-model';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';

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
  const [category, setCategory] = useState('All');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [seen, setSeen] = useState<string[] | null>(null);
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
    })().finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [online, revision]);
  useEffect(() => {
    let active = true;
    void loadSeenAnnouncements().then(ids => { if (active) setSeen(ids); }).catch(() => { if (active) setSeen([]); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!online) return;
    const timer = setInterval(() => { if (AppState.currentState === 'active') setRevision(v => v + 1); }, 300000);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') setRevision(v => v + 1); });
    return () => { clearInterval(timer); listener.remove(); };
  }, [online]);
  const unreadCount = seen === null ? 0 : (feed?.items || []).filter(item => !seen.includes(item.id)).length;
  useEffect(() => {
    if (expanded && online) setRevision(v => v + 1);
  }, [expanded, online]);
  useEffect(() => {
    if (!expanded || !feed || seen === null) return;
    const ids = feed.items.map(item => item.id);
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
  const items = (feed?.items || []).filter(item => category === 'All' || item.category === category);
  const list = () => (
    <View style={s.list}>
      {items.map(item => (
        <Pressable key={item.id} accessibilityRole="link" accessibilityLabel={item.title + '. Open official notice'} onPress={() => void open(item.url)} style={[s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
          <Text style={[s.meta, { color: palette.accentStrong }]}>{item.publishedAt} · {item.department || 'AKTU'}</Text>
          <Text style={[s.title, { color: palette.text }]}>{item.title}</Text>
          <Text style={[s.meta, { color: palette.muted }]}>Official AKTU circular (aktu.ac.in) ↗</Text>
        </Pressable>
      ))}
      {!items.length && !loading && !error && <Text style={{ color: palette.muted }}>{online ? 'No official AKTU announcements to show yet.' : 'Connect to check official AKTU announcements.'}</Text>}
    </View>
  );
  const status = feed?.lastUpdated ? 'Updated ' + new Date(feed.lastUpdated).toLocaleString() + (feed.stale ? ' · Cached' : '') : 'Live circulars from AKTU (aktu.ac.in)';
  return { unreadCount, content: expanded ? (
    <>
      <View style={[s.officialBadge, { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder }]}>
        <Text style={[s.officialBadgeText, { color: palette.bannerText }]}>
          OFFICIAL AKTU CIRCULARS · aktu.ac.in
        </Text>
      </View>
      <Text style={[s.meta, { color: palette.muted }]}>{status}</Text>
      <View style={s.filterRow}>
        {['All','Exams','Results','General'].map(value => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: category === value }}
            onPress={() => setCategory(value)}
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
      <Text style={[s.meta, { color: palette.muted }]}>Categories are automatic. Titles and departments are from AKTU.</Text>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.list}>{loading && <LoadingIndicator color={palette.accentStrong} />}{list()}</ScrollView>
      {!!error && <Text style={{ color: palette.muted }}>{error}</Text>}
      <View style={s.row}><Action label="Refresh" disabled={!online || loading} secondary theme={theme} onPress={() => setRevision(value => value + 1)} /><Action label="Official circulars ↗" secondary theme={theme} onPress={() => void open(OFFICIAL_CIRCULARS_URL)} /></View>
    </>
  ) : null };
}
const s = StyleSheet.create({
  officialBadge: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  officialBadgeText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6 },
  list: { gap: 10 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  meta: { fontSize: 11, lineHeight: 16 },
  title: { fontSize: 14, lineHeight: 21, fontWeight: '700' }, card: { padding: 14, borderWidth: 1, borderRadius: 18, gap: 5 },
  filter: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  filterText: { fontSize: 12.5, fontWeight: '700' }
});
