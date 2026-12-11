import React, { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Action from './Action';
import { BackIcon } from './StudyArtwork';
import Svg, { Path } from 'react-native-svg';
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
  openTriggerRef,
  showOfficialLabel = false,
  onLatestItem
}: {
  theme: ThemeMode;
  online: boolean;
  openTriggerRef?: React.MutableRefObject<(() => void) | null>;
  showOfficialLabel?: boolean;
  onLatestItem?: (item: AnnouncementFeed['items'][number] | null) => void;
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
    if (feed?.items?.length && seen !== null) {
      const merged = Array.from(new Set([...seen, ...feed.items.map(item => item.id)])).slice(0, 200);
      if (merged.length !== seen.length) {
        setSeen(merged);
        void saveSeenAnnouncements(merged).catch(() => {});
      }
    }
    if (online) setRevision(v => v + 1);
  }
  if (openTriggerRef) openTriggerRef.current = showNotifications;
  useEffect(() => {
    if (!expanded || !feed || seen === null) return;
    const ids = feed.items.map(item => item.id);
    if (ids.every(id => seen.includes(id))) return;
    const merged = Array.from(new Set([...seen, ...ids])).slice(0, 200);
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
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={unread ? 'Official AKTU Notifications, new announcements' : 'Official AKTU Notifications'}
        onPress={showNotifications}
        style={[
          showOfficialLabel ? s.bellLabeled : s.bell,
          { backgroundColor: palette.card, borderColor: unread ? '#EF4444' : palette.lineSoft }
        ]}
      >
        <View style={s.bellIconWrap}>
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={palette.text} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
          </Svg>
          {unread && <View style={[s.unreadDot, { borderColor: palette.card }]} />}
        </View>
        {showOfficialLabel && (
          <Text style={[s.bellLabelText, { color: palette.text }]} numberOfLines={1}>
            Official AKTU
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
            <Text style={[s.heading, { color: palette.text }]}>Official AKTU Notices</Text>
          </View>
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
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.list}>{loading && <ActivityIndicator color={palette.accentStrong} />}{list()}</ScrollView>
          {!!error && <Text style={{ color: palette.muted }}>{error}</Text>}
          <View style={s.row}><Action label="Refresh" disabled={!online || loading} secondary theme={theme} onPress={() => setRevision(value => value + 1)} /><Action label="Official circulars ↗" secondary theme={theme} onPress={() => void open(OFFICIAL_CIRCULARS_URL)} /></View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}
const s = StyleSheet.create({
  bell: { width: 38, height: 38, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  backIconBtn: { width: 38, height: 38, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  bellLabeled: {
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7
  },
  bellIconWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  unreadDot: {
    position: 'absolute',
    top: -3,
    right: -4,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#EF4444',
    borderWidth: 2
  },
  bellLabelText: { fontSize: 12.5, fontWeight: '700' },
  officialBadge: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  officialBadgeText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6 },
  root: { flex: 1, padding: 18, gap: 12 }, list: { gap: 10 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  heading: { fontSize: 18, fontWeight: '800', flexShrink: 1 }, meta: { fontSize: 11, lineHeight: 16 },
  title: { fontSize: 14, lineHeight: 21, fontWeight: '700' }, card: { padding: 14, borderWidth: 1, borderRadius: 18, gap: 5 },
  filter: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  filterText: { fontSize: 12.5, fontWeight: '700' }
});
