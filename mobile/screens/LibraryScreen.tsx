import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProjectLinks, useProjectInfo } from '../components/ProjectInfo';
import Action from '../components/Action';
import { GlassTabBar, TabBarProvider, useTabBarScroll } from '../components/glass-tab-bar';
import type { GlassTabConfig } from '../components/glass-tab-bar';
import ReaderScreen from './ReaderScreen';
import { ApiError, apiGet } from '../services/api';
import { libraryStore } from '../services/library-store';
import { downloads } from '../services/downloads';
import { displaySize, LibraryError, readableMaterial } from '../services/types';
import type { CataloguePage, LocalDocument, Material, ReadableMaterial, Subject } from '../services/types';

type TabKey = 'home' | 'search' | 'downloads' | 'profile';

export default function LibraryScreen(props: { owner: string; name: string; online: boolean; onSignIn: () => void; onSignOut: () => Promise<void> }) {
  return (
    <TabBarProvider>
      <LibraryContent {...props} />
    </TabBarProvider>
  );
}

function LibraryContent({ owner, name, online, onSignIn, onSignOut }: { owner: string; name: string; online: boolean; onSignIn: () => void; onSignOut: () => Promise<void> }) {
  const [tab, setTab] = useState<TabKey>(online ? 'home' : 'downloads');
  const openInfo = useProjectInfo();
  const [section, setSection] = useState<'notes' | 'handwritten' | 'pyq' | 'syllabus' | null>(null);
  const [semester, setSemester] = useState<number | null>(null);
  const [subject, setSubject] = useState<Subject | null>(null);
  const [query, setQuery] = useState(''); const [search, setSearch] = useState('');
  const [page, setPage] = useState(1); const [revision, setRevision] = useState(0);
  const [remote, setRemote] = useState<{ scope: string; items: (Subject | Material)[]; total: number }>({ scope: '', items: [], total: 0 });
  const [recent, setRecent] = useState<LocalDocument[]>([]);
  const [local, setLocal] = useState<LocalDocument[]>([]);
  const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(false);
  const [fraction, setFraction] = useState(0); const [notice, setNotice] = useState('');
  const [reader, setReader] = useState<{ material: ReadableMaterial; path: string } | null>(null);
  const alive = useRef(true);
  const searchInputRef = useRef<TextInput>(null);
  const { scrollHandler, expand } = useTabBarScroll();
  const isBrowseTab = tab === 'home' || tab === 'search';
  const materialsView = !!subject || !!section;
  const isDashboard = tab === 'home' && !section && !subject && !search;
  const scope = `${subject?._id || 'subjects'}:${section}:${semester}`;
  const refresh = useCallback(async () => { const [items, history] = owner ? await Promise.all([(await downloads()).list(owner), (await libraryStore()).list(owner)]) : [[], []]; if (alive.current) { setLocal(items); setRecent(history.filter(item => item.lastRead > 0).slice(0, 6)); } }, [owner]);
  useEffect(() => { alive.current = true; void refresh().catch(() => setNotice('Could not load Downloads. Please try again.')); return () => { alive.current = false; if (owner) void downloads().then(manager => manager.cancel(owner)).catch(() => {}); }; }, [owner, refresh]);
  useEffect(() => {
    if (!isBrowseTab || !online) return;
    const controller = new AbortController(); let active = true; setLoading(true); setNotice('');
    const params = new URLSearchParams({ page: String(page), limit: '20' });
    if (subject) params.set('subjectId', subject._id);
    if (search) params.set('q', search);
    if (section) params.set('type', section);
    if (semester) params.set('semester', String(semester));
    apiGet<CataloguePage<Subject | Material>>(`/api/${materialsView ? 'materials' : 'subjects'}?${params}`, controller.signal)
      .then(data => { if (active) setRemote({ scope, items: data.items, total: data.total }); })
      .catch(() => { if (active) { setRemote({ scope, items: [], total: 0 }); setNotice('Could not reach the library. Your Downloads still work offline.'); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [isBrowseTab, subject, online, page, search, revision, scope, section, semester, materialsView]);
  useEffect(() => { if (!online && isBrowseTab) setTab('downloads'); }, [online, isBrowseTab]);
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => { if (reader) return false; if (isBrowseTab && (subject || section)) { setSubject(null); setSection(null); setPage(1); setSearch(''); setQuery(''); return true; } return false; });
    return () => listener.remove();
  }, [reader, isBrowseTab, subject, section]);
  const tabs: GlassTabConfig[] = useMemo(() => [
    { key: 'home', label: 'Home', icon: 'home' },
    { key: 'search', label: 'Browse', icon: 'search' },
    { key: 'downloads', label: 'Library', icon: 'library' },
    { key: 'profile', label: 'Profile', icon: 'profile', avatarText: name.trim()[0] || 'A' }
  ], [name]);
  const handleTabSelect = useCallback((nextKey: string) => {
    const next = nextKey as TabKey;
    expand();
    if (!online && (next === 'home' || next === 'search')) {
      setTab('downloads');
      setNotice('You are offline. Showing your saved Downloads.');
      return;
    }
    setTab(next);
    if (next === 'home') { setSubject(null); setSection(null); setSearch(''); setQuery(''); setPage(1); }
    if (next === 'downloads') {
      void refresh().catch(() => setNotice('Could not refresh Downloads.'));
    } else if (next === 'search') {
      setTimeout(() => searchInputRef.current?.focus(), 120);
    }
  }, [online, expand, refresh]);
  async function run(action: () => Promise<void>) {
    if (busy) return; setBusy(true); setFraction(0); setNotice('');
    try { await action(); }
    catch (error) { if (alive.current) setNotice(error instanceof ApiError || error instanceof LibraryError ? error.message : 'Something went wrong. Please try again.'); }
    finally { if (alive.current) setBusy(false); }
  }
  function open(input: Material) {
    if (!owner) { onSignIn(); return; }
    void run(async () => {
      const material = readableMaterial(input);
      const path = await (await downloads()).readable(owner, material, online, value => { if (alive.current) setFraction(value); });
      if (alive.current) setReader({ material, path });
    });
  }
  const save = (input: Material) => { if (!owner) { onSignIn(); return; } void run(async () => { await (await downloads()).save(owner, readableMaterial(input), value => { if (alive.current) setFraction(value); }); await refresh(); if (alive.current) setNotice('Saved in Downloads. You can read it offline.'); }); };
  const remove = (material: ReadableMaterial) => Alert.alert('Remove download?', 'You can download it again when online.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => void run(async () => { await (await downloads()).remove(owner, material); await refresh(); }) }]);
  function signOut() { Alert.alert('Sign out?', 'Your offline PDFs and saved reading data on this phone will be removed.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign out', onPress: () => void run(onSignOut) }]); }
  const closeReader = useCallback(() => { setReader(null); void refresh().catch(() => {}); }, [refresh]);
  if (reader) return <ReaderScreen owner={owner} material={reader.material} path={reader.path} online={online} onClose={closeReader} />;
  const records: (Subject | Material | LocalDocument)[] = tab === 'downloads' ? local : remote.scope === scope ? remote.items : [];
  const totalSavedBytes = local.reduce((sum, item) => sum + item.material.size, 0);
  return <SafeAreaView edges={['top', 'left', 'right']} style={s.root}>
    <View style={s.header}><View style={s.grow}><Text style={s.brand}>AKTU NOTES</Text><Text style={s.title}>{tab === 'home' ? `Namaste, ${name.split(' ')[0]}` : tab === 'profile' ? 'Profile' : tab === 'downloads' ? 'Library' : 'Browse'}</Text></View><Action label={owner ? "About" : "Log in"} secondary onPress={owner ? () => openInfo('about') : onSignIn} disabled={busy} /></View>
    {!online && <Text style={s.banner}>You’re offline. Downloaded PDFs are available in Library.</Text>}
    {isBrowseTab && <View style={s.searchBox}>
      {(subject || section) && <Action label="Back to home" secondary disabled={busy} onPress={() => { setSubject(null); setSection(null); setTab('home'); setPage(1); setSearch(''); setQuery(''); }} />}
      <Text style={s.heading}>{subject?.name || (section === 'pyq' ? 'AKTU PYQs' : section === 'syllabus' ? 'Syllabus' : section === 'handwritten' ? 'Handwritten notes' : section === 'notes' ? 'Notes' : tab === 'search' ? 'Search Library' : 'Your study space. Always free.')}</Text>
      <TextInput ref={searchInputRef} accessibilityLabel={materialsView ? 'Search material titles' : 'Search subjects'} placeholder={materialsView ? 'Search material titles' : 'Search subjects by name or code'} value={query} onChangeText={setQuery} style={s.input} editable={!busy} returnKeyType="search" onSubmitEditing={() => { setPage(1); setSearch(query.trim()); }} />
      {!isDashboard && <ScrollView horizontal showsHorizontalScrollIndicator={false}><View style={s.row}>{[null, 1, 2, 3, 4, 5, 6, 7, 8].map(value => <Action key={String(value)} label={value ? `Sem ${value}` : 'All semesters'} secondary={semester !== value} onPress={() => { setSemester(value); setPage(1); }} />)}</View></ScrollView>}
      <View style={s.row}><Action label="Search" secondary disabled={busy || loading} onPress={() => { setPage(1); setSearch(query.trim()); setRevision(value => value + 1); }} /><Action label="Refresh" secondary disabled={busy || loading} onPress={() => setRevision(value => value + 1)} /></View>
    </View>}
    {busy && <View style={s.status}><ActivityIndicator /><Text style={s.muted}>{fraction > 0 ? `${Math.round(fraction * 100)}%` : 'Please wait…'}</Text><Action label="Cancel download" secondary onPress={() => void downloads().then(manager => manager.cancel(owner))} /></View>}
    <Text accessibilityLiveRegion="polite" style={s.notice}>{notice}</Text>
    {loading && isBrowseTab && <ActivityIndicator accessibilityLabel="Loading study materials" />}
    {tab === 'profile' ? (
      <Animated.ScrollView onScroll={scrollHandler} scrollEventThrottle={16} contentContainerStyle={s.profileBody}>
        <View style={s.card}>
          <Text style={s.cardTitle}>{owner ? name : 'Welcome, student'}</Text>
          <Text style={s.muted}>{!owner ? 'Browse freely. Sign in to read and save PDFs.' : online ? 'Online · Full catalogue access' : 'Offline · Saved PDFs only'}</Text>
          <Text style={s.muted}>{local.length} saved {local.length === 1 ? 'document' : 'documents'} · {displaySize(totalSavedBytes)} stored privately</Text>
          <Action label={owner ? "Sign out" : "Log in / Create account"} secondary onPress={owner ? signOut : onSignIn} disabled={busy} />
        </View>
        <View style={s.card}><Text style={s.cardTitle}>Who made this app?</Text><Text style={s.muted}>Two third-year B.Tech students. One shared study space.</Text><Action label="Meet Ansh & Aditya" secondary onPress={() => openInfo('about')} /></View><ProjectLinks />
      </Animated.ScrollView>
    ) : (
      <Animated.FlatList<Subject | Material | LocalDocument>
        data={isDashboard ? [] : records}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        // Lag fix (low-end Android): don't keep off-screen cards mounted,
        // and render in small batches instead of all 20 at once.
        removeClippedSubviews
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={5}
        updateCellsBatchingPeriod={50}
        keyExtractor={item => 'material' in item ? `${item.material._id}:${item.material.contentHash}` : item._id}
        contentContainerStyle={s.list}
        ListHeaderComponent={isDashboard ? <View style={s.dashboard}><Text style={s.muted}>Your notes and AKTU previous year papers — sorted like folders, nothing else in the way.</Text><Text style={s.heading}>Continue Reading</Text>{recent.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false}>{recent.map(item => <Pressable key={item.material._id} accessibilityRole="button" onPress={() => open(item.material)} style={s.resume}><Text style={s.resumeTag}>{item.material.type.toUpperCase()}</Text><Text style={s.resumeTitle}>{item.material.title}</Text><Text style={s.resumeCopy}>Page {item.page} of {item.material.pageCount} · Continue →</Text></Pressable>)}</ScrollView> : <View style={s.card}><Text style={s.muted}>Your next study session starts here. Open a PDF and pick up where you left off.</Text></View>}<Text style={s.heading}>What are we studying today?</Text><View style={s.entries}>{([{ key: 'notes', title: 'Notes', icon: '▤', copy: 'Study material, organised by semester.' }, { key: 'pyq', title: 'AKTU PYQs', icon: '▧', copy: 'Previous year papers for exam practice.' }, { key: 'handwritten', title: 'Handwritten', icon: '✎', copy: 'Student notes, ready for revision.' }, { key: 'syllabus', title: 'Syllabus', icon: '≡', copy: 'Know what to study, subject by subject.' }] as const).map(entry => <Pressable key={entry.key} accessibilityRole="button" onPress={() => { setSection(entry.key); setSubject(null); setPage(1); setSearch(''); setQuery(''); }} style={s.entry}><Text style={s.entryIcon}>{entry.icon}</Text><Text style={s.cardTitle}>{entry.title}</Text><Text style={s.muted}>{entry.copy}</Text><Text style={s.entryLink}>Explore →</Text></Pressable>)}</View><Pressable accessibilityRole="button" onPress={() => openInfo('about')}><Text style={s.credit}>Made with love by Ansh Vishwakarma and Aditya Chaubey ♥</Text></Pressable><ProjectLinks /></View> : null}
        ListEmptyComponent={isDashboard ? null : <Text style={s.empty}>{loading ? 'Loading…' : tab === 'downloads' ? 'No downloads yet. Browse materials and tap Download to save them inside the app.' : 'No matching materials yet. Try another search or check back after notes are added.'}</Text>}
        ListFooterComponent={isDashboard ? null : tab === 'downloads' ? <Text style={s.privateNote}>{displaySize(totalSavedBytes)} saved · Only inside this app</Text> : <View style={s.pagination}><Action label="Previous" secondary disabled={busy || loading || page === 1} onPress={() => setPage(value => value - 1)} /><Text style={s.muted}>Page {page}</Text><Action label="Next" secondary disabled={busy || loading || page * 20 >= remote.total} onPress={() => setPage(value => value + 1)} /></View>}
        renderItem={({ item }) => {
          if (isBrowseTab && !materialsView) {
            const value = item as Subject;
            return <View style={s.card}><Text style={s.cardTitle}>{value.name}</Text><Text style={s.muted}>{value.code} · Sem {value.semester} · {value.branches.join(', ')} · {value.syllabusVersion}</Text><Action label="View materials" disabled={busy} onPress={() => { setSubject(value); setQuery(''); setSearch(''); setPage(1); }} /></View>;
          }
          const material = 'material' in item ? item.material : item as Material;
          const stored = local.some(value => value.material._id === material._id && value.material.contentHash === material.contentHash);
          return <View style={s.card}><Text style={s.cardTitle}>{material.title}</Text><Text style={s.muted}>{material.source} · {material.type} · {displaySize(material.size)}{material.pageCount ? ` · ${material.pageCount} pages` : ''}</Text><View style={s.row}>
            <Action label="Read PDF" disabled={busy} onPress={() => open(material)} /><Action label={tab === 'downloads' ? 'Remove download' : stored ? 'Downloaded' : 'Download'} secondary disabled={busy || (isBrowseTab && (stored || !online))} onPress={() => tab === 'downloads' ? remove(readableMaterial(material)) : save(material)} />
          </View></View>;
        }}
      />
    )}
    <GlassTabBar tabs={tabs} activeKey={tab} onSelect={handleTabSelect} />
  </SafeAreaView>;
}
const s = StyleSheet.create({ root: { flex: 1, backgroundColor: '#F4F5F7' }, header: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 20, paddingBottom: 10 }, grow: { flex: 1 }, brand: { color: '#B45309', fontSize: 11, fontWeight: '800', letterSpacing: 2 }, title: { color: '#17191C', fontSize: 25, fontWeight: '800', marginTop: 6 }, banner: { backgroundColor: '#FFF7ED', padding: 12, color: '#9A4A08' }, searchBox: { paddingHorizontal: 20, gap: 10 }, heading: { color: '#17191C', fontSize: 19, fontWeight: '700', marginTop: 4 }, input: { backgroundColor: 'white', borderRadius: 12, borderWidth: 1, borderColor: '#D9DDE3', padding: 13, color: '#17191C' }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }, list: { padding: 20, paddingBottom: 112, gap: 14 }, profileBody: { padding: 20, paddingBottom: 112, gap: 14 }, dashboard: { gap: 20 }, entries: { flexDirection: 'row', flexWrap: 'wrap', gap: 13 }, entry: { flexGrow: 1, flexBasis: 145, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E8EBEF', borderRadius: 20, padding: 18, gap: 10 }, entryIcon: { width: 42, height: 42, textAlign: 'center', textAlignVertical: 'center', backgroundColor: '#17191C', color: '#FFFFFF', borderRadius: 13, fontSize: 24 }, entryLink: { color: '#B45309', fontSize: 12, fontWeight: '700' }, credit: { color: '#5B6470', textAlign: 'center', lineHeight: 22, padding: 12 }, resume: { width: 252, minHeight: 158, marginRight: 14, backgroundColor: '#302715', borderRadius: 16, padding: 18, justifyContent: 'flex-end', gap: 10 }, resumeTitle: { color: '#FFFFFF', fontWeight: '800', fontSize: 18 }, resumeTag: { color: '#FBBF24', fontSize: 11, fontWeight: '700' }, resumeCopy: { color: '#FFFFFF', fontSize: 12 }, card: { backgroundColor: 'white', borderRadius: 24, padding: 18, gap: 9 }, cardTitle: { color: '#17191C', fontSize: 17, fontWeight: '700' }, muted: { color: '#5B6470', lineHeight: 20 }, empty: { color: '#5B6470', lineHeight: 24, paddingTop: 20 }, status: { padding: 12, gap: 8, alignItems: 'center' }, notice: { color: '#9A4A08', paddingHorizontal: 20, lineHeight: 20, marginTop: 6 }, privateNote: { color: '#5B6470', textAlign: 'center', padding: 12 }, pagination: { padding: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' } });
