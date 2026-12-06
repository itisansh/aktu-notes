import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import Pdf from 'react-native-pdf';
import type { PdfRef } from 'react-native-pdf';
import Action from '../components/Action';
import { libraryStore } from '../services/library-store';
import { downloads } from '../services/downloads';
import type { ReadableMaterial } from '../services/types';

export default function ReaderScreen({ owner, material, path, online, onClose }: { owner: string; material: ReadableMaterial; path: string; online: boolean; onClose: () => void }) {
  const pdf = useRef<PdfRef>(null);
  const currentPage = useRef(1);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [initialPage, setInitialPage] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [marks, setMarks] = useState<number[]>([]);
  const [scale, setScale] = useState(1);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const source = useMemo(() => ({ uri: `file://${path}`, cache: false }), [path]);
  useEffect(() => {
    let active = true;
    Promise.all([libraryStore(), downloads()]).then(async ([store, manager]) => {
      const [last, bookmarks, entries] = await Promise.all([store.page(owner, material), store.bookmarks(owner, material), manager.list(owner)]);
      if (active) { currentPage.current = last; setPage(last); setInitialPage(last); setMarks(bookmarks); setSaved(entries.some(item => item.material._id === material._id && item.material.contentHash === material.contentHash)); }
    }).catch(() => { if (active) { setInitialPage(1); setNotice('Could not restore your reading position.'); } });
    return () => {
      active = false; clearTimeout(timer.current);
      void libraryStore().then(store => store.savePage(owner, material, currentPage.current)).catch(() => {});
      void downloads().then(manager => manager.release(owner, material)).catch(() => {});
    };
  }, [owner, material]);
  useEffect(() => { const listener = BackHandler.addEventListener('hardwareBackPress', () => { if (!busy) onClose(); return true; }); return () => listener.remove(); }, [busy, onClose]);
  async function bookmark() {
    if (busy) return; setBusy(true);
    try { const store = await libraryStore(); await store.toggleBookmark(owner, material, page); setMarks(await store.bookmarks(owner, material)); }
    catch { setNotice('Could not save the bookmark. Please try again.'); }
    finally { setBusy(false); }
  }
  async function save() {
    setBusy(true); setNotice('Saving inside the app…');
    try { await (await downloads()).save(owner, material, () => {}, true); setSaved(true); setNotice('Available in Downloads, including offline.'); }
    catch { setNotice('Could not save this download. Check your connection and phone storage.'); }
    finally { setBusy(false); }
  }
  function changed(value: number) {
    currentPage.current = value; setPage(value); clearTimeout(timer.current);
    timer.current = setTimeout(() => { void libraryStore().then(store => store.savePage(owner, material, value)).catch(() => setNotice('Could not save your reading position.')); }, 350);
  }
  return <SafeAreaView style={s.root}>
    <View style={s.header}><Action label="Back" onPress={onClose} disabled={busy} secondary /><View style={s.grow}><Text numberOfLines={2} style={s.title}>{material.title}</Text><Text numberOfLines={1} style={s.muted}>{material.source}</Text></View></View>
    {initialPage === null ? <ActivityIndicator style={s.pdf} accessibilityLabel="Loading PDF" /> : <Pdf ref={pdf} source={source} page={initialPage} horizontal={false} enablePaging={false} singlePage={false} fitPolicy={0} minScale={1} maxScale={4} scale={scale} trustAllCerts={false} enableTextSelection onPageChanged={changed} onError={() => setNotice('This PDF could not be opened. Remove its download and try again.')} onPressLink={() => setNotice('External links are unavailable in this reader.')} onLoadComplete={() => pdf.current?.setPage(initialPage)} style={s.pdf} />}
    <View style={s.footer}><Text accessibilityLiveRegion="polite" style={s.counter}>Page {page} / {material.pageCount}</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tools}>
      <Action label="Zoom −" secondary onPress={() => setScale(value => Math.max(1, value - .25))} disabled={scale <= 1} /><Action label="Zoom +" secondary onPress={() => setScale(value => Math.min(4, value + .25))} disabled={scale >= 4} />
      <Action label={marks.includes(page) ? 'Remove bookmark' : 'Bookmark page'} onPress={() => void bookmark()} disabled={busy} secondary />
      {marks.length > 0 && <Action label="Next bookmark" secondary onPress={() => pdf.current?.setPage(marks.find(value => value > page) ?? marks[0])} />}
      <Action label={saved ? 'Saved offline' : 'Save offline'} onPress={() => void save()} disabled={busy || saved || !online} />
    </ScrollView>{busy && <ActivityIndicator />}<Text accessibilityLiveRegion="polite" style={s.notice}>{notice}</Text></View>
  </SafeAreaView>;
}
const s = StyleSheet.create({ root: { flex: 1, backgroundColor: '#F4F5F7' }, header: { flexDirection: 'row', padding: 14, gap: 12, alignItems: 'center' }, grow: { flex: 1 }, title: { color: '#17191C', fontWeight: '800', fontSize: 16 }, muted: { color: '#5B6470', marginTop: 4, fontSize: 12 }, pdf: { flex: 1, width: '100%', backgroundColor: '#D9DDE3' }, footer: { paddingVertical: 10 }, counter: { textAlign: 'center', fontWeight: '700', color: '#17191C', marginBottom: 10 }, tools: { paddingHorizontal: 12, gap: 8 }, notice: { color: '#9A4A08', paddingHorizontal: 16, lineHeight: 19, marginTop: 6 } });
