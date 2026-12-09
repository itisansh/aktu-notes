import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Action from './Action';
import { openExternalResourceUrl } from '../screens/ResourceWebViewScreen';
import { Text } from './Typography';
import { fetchAnnouncements, loadCachedAnnouncements } from '../services/announcements';
import { isAnnouncementUrl, OFFICIAL_CIRCULARS_URL } from '../services/announcements-model';
import type { AnnouncementFeed } from '../services/announcements-model';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';

export default function AnnouncementSection({ theme, online }: { theme: ThemeMode; online: boolean }) {
  const palette = getTheme(theme);
  const [feed, setFeed] = useState<AnnouncementFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [category, setCategory] = useState('All');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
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
        if (active) { setFeed(prev => prev ? { ...prev, stale: true } : null); setError('Could not refresh announcements.'); }
      }
    })().finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [online, revision]);

  async function open(url: string) {
    if (url !== OFFICIAL_CIRCULARS_URL && !isAnnouncementUrl(url)) return;
    const opened = await openExternalResourceUrl(url, palette);
    if (!opened) setError('Could not open the official notice. Try the circulars page.');
  }
  const items = (feed?.items || []).filter(item => category === 'All' || item.category === category);
  const list = (all: boolean) => (
    <View style={s.list}>
      {(all ? items : (feed?.items || []).slice(0, 3)).map(item => (
        <Pressable key={item.id} accessibilityRole="link" accessibilityLabel={item.title + '. Open official notice'} onPress={() => void open(item.url)} style={({ pressed }) => [s.card, { backgroundColor: palette.card, borderColor: palette.lineSoft, opacity: pressed ? 0.8 : 1 }]}>
          <Text style={[s.meta, { color: palette.accentStrong }]}>{item.publishedAt} · {item.department || 'AKTU'}</Text>
          <Text numberOfLines={all ? undefined : 2} style={[s.title, { color: palette.text }]}>{item.title}</Text>
          <Text style={[s.meta, { color: palette.muted }]}>Official AKTU notice ↗</Text>
        </Pressable>
      ))}
      {!items.length && all && <Text style={{ color: palette.muted }}>No notices in this category.</Text>}
    </View>
  );
  const status = feed?.lastUpdated ? 'Last updated ' + new Date(feed.lastUpdated).toLocaleString() + (feed.stale ? ' · Cached' : '') : 'Updates from AKTU’s official circulars';
  return (
    <View style={s.list}>
      <View style={s.row}>
        <Text style={[s.heading, { color: palette.text }]}>AKTU Announcements</Text>
        <Action label="View all" secondary theme={theme} onPress={() => setExpanded(true)} />
      </View>
      <Text style={[s.meta, { color: palette.muted }]}>{status}</Text>
      {loading && !feed && <ActivityIndicator color={palette.accentStrong} />}
      {list(false)}
      {!loading && !feed?.items.length && <Text style={{ color: palette.muted }}>{online ? 'Announcements are not available yet.' : 'Connect to load announcements.'}</Text>}
      {!!error && <Text accessibilityLiveRegion="polite" style={{ color: palette.muted }}>{error}</Text>}
      <Modal visible={expanded} animationType="slide" onRequestClose={() => setExpanded(false)}>
        <SafeAreaView style={[s.root, { backgroundColor: palette.panel }]}>
          <View style={s.row}><Action label="← Back" secondary theme={theme} onPress={() => setExpanded(false)} /><Text style={[s.heading, { color: palette.text }]}>Announcements</Text></View>
          <Text style={[s.meta, { color: palette.muted }]}>{status}</Text>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {['All','Exams','Results','General'].map(value => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: category === value }} onPress={() => setCategory(value)} style={[s.filter, { backgroundColor: category === value ? palette.ink : palette.cardAlt }]}><Text style={{ color: category === value ? palette.inkText : palette.text }}>{value}</Text></Pressable>)}
          </View>
          <Text style={[s.meta, { color: palette.muted }]}>Categories are automatic. Titles and departments are from AKTU.</Text>
          <ScrollView contentContainerStyle={s.list}>{list(true)}</ScrollView>
          {!!error && <Text style={{ color: palette.muted }}>{error}</Text>}
          <View style={s.row}><Action label="Refresh" disabled={!online || loading} secondary theme={theme} onPress={() => setRevision(value => value + 1)} /><Action label="Official circulars ↗" secondary theme={theme} onPress={() => void open(OFFICIAL_CIRCULARS_URL)} /></View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, padding: 18, gap: 12 }, list: { gap: 10 }, row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  heading: { fontSize: 18, fontWeight: '800', flexShrink: 1 }, meta: { fontSize: 11, lineHeight: 16 },
  title: { fontSize: 14, lineHeight: 21, fontWeight: '700' }, card: { padding: 12, borderWidth: 1, borderRadius: 16, gap: 5 }, filter: { padding: 10, borderRadius: 12 }
});
