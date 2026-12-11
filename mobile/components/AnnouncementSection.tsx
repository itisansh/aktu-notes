import React, { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Action from './Action';
import Svg, { Path, Circle } from 'react-native-svg';
import { openExternalResourceUrl } from '../screens/ResourceWebViewScreen';
import { Text } from './Typography';
import { fetchAnnouncements, loadCachedAnnouncements, loadSeenAnnouncements, saveSeenAnnouncements } from '../services/announcements';
import { isAnnouncementUrl, OFFICIAL_CIRCULARS_URL } from '../services/announcements-model';
import type { AnnouncementFeed } from '../services/announcements-model';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';

export default function AnnouncementSection({
  theme,
  online,
  openTriggerRef
}: {
  theme: ThemeMode;
  online: boolean;
  openTriggerRef?: React.MutableRefObject<(() => void) | null>;
}) {
  const palette = getTheme(theme);
  const [feed, setFeed] = useState<AnnouncementFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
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
  const unread = seen !== null && (feed?.items || []).some(item => !seen.includes(item.id));
  function showNotifications() {
    setExpanded(true);
    if (online) setRevision(v => v + 1);
  }
  if (openTriggerRef) openTriggerRef.current = showNotifications;
  useEffect(() => {
    if (!expanded || !feed || seen === null) return;
    const ids = feed.items.map(item => item.id);
    if (ids.every(id => seen.includes(id))) return;
    setSeen(ids);
    void saveSeenAnnouncements(ids).catch(() => {});
  }, [expanded, feed, seen]);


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
          <Text style={[s.meta, { color: palette.muted }]}>Official AKTU notice ↗</Text>
        </Pressable>
      ))}
      {!items.length && !loading && !error && <Text style={{ color: palette.muted }}>{online ? 'No announcements to show yet.' : 'Connect to check for announcements.'}</Text>}
    </View>
  );
  const status = feed?.lastUpdated ? 'Last updated ' + new Date(feed.lastUpdated).toLocaleString() + (feed.stale ? ' · Cached' : '') : 'Updates from AKTU’s official circulars';
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={unread ? 'Notifications, new announcements' : 'Notifications'} onPress={showNotifications} style={[s.bell, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
        <Svg width={23} height={23} viewBox="0 0 24 24" fill="none" stroke={palette.text} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
          {unread && <Circle cx={19} cy={4} r={3} fill={palette.accentStrong} stroke={palette.card} />}
        </Svg>
      </Pressable>
      <Modal visible={expanded} animationType="slide" onRequestClose={() => setExpanded(false)}>
        <SafeAreaView style={[s.root, { backgroundColor: palette.panel }]}>
          <View style={s.row}><Action label="← Back" secondary theme={theme} onPress={() => setExpanded(false)} /><Text style={[s.heading, { color: palette.text }]}>Notifications</Text></View>
          <Text style={[s.meta, { color: palette.muted }]}>{status}</Text>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {['All','Exams','Results','General'].map(value => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: category === value }} onPress={() => setCategory(value)} style={[s.filter, { backgroundColor: category === value ? palette.ink : palette.cardAlt }]}><Text style={{ color: category === value ? palette.inkText : palette.text }}>{value}</Text></Pressable>)}
          </View>
          <Text style={[s.meta, { color: palette.muted }]}>Categories are automatic. Titles and departments are from AKTU.</Text>
          <ScrollView contentContainerStyle={s.list}>{loading && <ActivityIndicator color={palette.accentStrong} />}{list()}</ScrollView>
          {!!error && <Text style={{ color: palette.muted }}>{error}</Text>}
          <View style={s.row}><Action label="Refresh" disabled={!online || loading} secondary theme={theme} onPress={() => setRevision(value => value + 1)} /><Action label="Official circulars ↗" secondary theme={theme} onPress={() => void open(OFFICIAL_CIRCULARS_URL)} /></View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}
const s = StyleSheet.create({
  bell: { width: 44, height: 44, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  root: { flex: 1, padding: 18, gap: 12 }, list: { gap: 10 }, row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  heading: { fontSize: 18, fontWeight: '800', flexShrink: 1 }, meta: { fontSize: 11, lineHeight: 16 },
  title: { fontSize: 14, lineHeight: 21, fontWeight: '700' }, card: { padding: 12, borderWidth: 1, borderRadius: 16, gap: 5 }, filter: { padding: 10, borderRadius: 12 }
});
