import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import Pdf from 'react-native-pdf';
import type { PdfRef } from 'react-native-pdf';
import Action from '../components/Action';
import { libraryStore } from '../services/library-store';
import { downloads } from '../services/downloads';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';
import type { ReadableMaterial } from '../services/types';

export default function ReaderScreen({
  owner,
  material,
  path,
  online,
  canSaveOffline = true,
  onRequireSignIn,
  appTheme = 'light',
  onClose
}: {
  owner: string;
  material: ReadableMaterial;
  path: string;
  online: boolean;
  canSaveOffline?: boolean;
  onRequireSignIn?: () => void;
  appTheme?: ThemeMode;
  onClose: () => void;
}) {
  const pdf = useRef<PdfRef>(null);
  const currentPage = useRef(1);
  const restoredInitialPage = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [initialPage, setInitialPage] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [marks, setMarks] = useState<number[]>([]);
  const [scale, setScale] = useState(1);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [readerTheme, setReaderTheme] = useState<ThemeMode>(appTheme);
  const palette = getTheme(readerTheme);
  const source = useMemo(() => ({ uri: `file://${path}`, cache: false }), [path]);

  useEffect(() => {
    let active = true;
    restoredInitialPage.current = false;
    Promise.all([libraryStore(), downloads()])
      .then(async ([store, manager]) => {
        const [last, bookmarks, entries] = await Promise.all([
          store.page(owner, material),
          store.bookmarks(owner, material),
          manager.list(owner)
        ]);
        if (active) {
          currentPage.current = last;
          setPage(last);
          setInitialPage(last);
          setMarks(bookmarks);
          setSaved(
            entries.some(
              (item) => item.material._id === material._id && item.material.contentHash === material.contentHash
            )
          );
        }
      })
      .catch(() => {
        if (active) {
          setInitialPage(1);
          setNotice('Could not restore your reading position.');
        }
      });
    return () => {
      active = false;
      clearTimeout(timer.current);
      void libraryStore()
        .then((store) => store.savePage(owner, material, currentPage.current))
        .catch(() => {});
      void downloads()
        .then((manager) => manager.release(owner, material))
        .catch(() => {});
    };
  }, [owner, material]);

  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!busy) onClose();
      return true;
    });
    return () => listener.remove();
  }, [busy, onClose]);

  async function bookmark() {
    if (busy) return;
    setBusy(true);
    try {
      const store = await libraryStore();
      await store.toggleBookmark(owner, material, page);
      setMarks(await store.bookmarks(owner, material));
    } catch {
      setNotice('Could not save the bookmark. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (busy) return;
    setBusy(true);
    setNotice('Saving inside the app…');
    try {
      await (await downloads()).save(owner, material, () => {}, true);
      setSaved(true);
      setNotice('Available in Library → Downloaded, including offline.');
    } catch {
      setNotice('Could not save this download. Check your connection and phone storage.');
    } finally {
      setBusy(false);
    }
  }

  function changed(value: number) {
    currentPage.current = value;
    setPage(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void libraryStore()
        .then((store) => store.savePage(owner, material, value))
        .catch(() => setNotice('Could not save your reading position.'));
    }, 350);
  }

  const progressPct = Math.max(0, Math.min(100, Math.round((page / Math.max(1, material.pageCount)) * 100)));

  return (
    <SafeAreaView style={[s.root, { backgroundColor: palette.panel }]}>
      <View style={s.header}>
        <Action label="Back" onPress={onClose} disabled={busy} secondary theme={readerTheme} />
        <View style={s.grow}>
          <Text numberOfLines={2} style={[s.title, { color: palette.text }]}>
            {material.title}
          </Text>
          <Text numberOfLines={1} style={[s.muted, { color: palette.muted }]}>
            {material.source} · in-app reader only
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Toggle reader dark mode"
          onPress={() => setReaderTheme((mode) => (mode === 'dark' ? 'light' : 'dark'))}
          style={[s.themeBtn, { backgroundColor: palette.card, borderColor: palette.line }]}
        >
          <Text style={[s.themeBtnText, { color: palette.text }]}>
            {readerTheme === 'dark' ? '☀' : '☾'}
          </Text>
        </Pressable>
      </View>

      {initialPage === null ? (
        <ActivityIndicator style={[s.pdf, { backgroundColor: palette.cardAlt }]} accessibilityLabel="Loading PDF" color={palette.accent} />
      ) : (
        <Pdf
          ref={pdf}
          source={source}
          page={initialPage}
          horizontal={false}
          enablePaging={false}
          singlePage={false}
          fitPolicy={0}
          minScale={1}
          maxScale={4}
          scale={scale}
          trustAllCerts={false}
          enableTextSelection
          onPageChanged={changed}
          onError={() => setNotice('This PDF could not be opened. Remove its download and try again.')}
          onPressLink={() => setNotice('External links are unavailable in this reader.')}
          onLoadComplete={(totalPages) => {
            if (!restoredInitialPage.current && initialPage > 1 && totalPages > 0) {
              restoredInitialPage.current = true;
              pdf.current?.setPage(Math.min(initialPage, totalPages));
            }
          }}
          style={[s.pdf, { backgroundColor: palette.cardAlt }]}
        />
      )}

      <View style={s.footer}>
        <View style={[s.progressTrack, { backgroundColor: palette.line }]}>
          <View style={[s.progressFill, { width: `${progressPct}%`, backgroundColor: palette.accent }]} />
        </View>

        <View style={s.counterRow}>
          <Text accessibilityLiveRegion="polite" style={[s.counter, { color: palette.text }]}>
            Page {page} / {material.pageCount}
          </Text>
          <Text style={[s.zoomPct, { color: palette.muted }]}>
            {Math.round(scale * 100)}% · {readerTheme === 'dark' ? 'Dark' : 'Light'}
          </Text>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tools}>
          <Action
            label="Zoom −"
            secondary
            theme={readerTheme}
            onPress={() => setScale((value) => Math.max(1, Number((value - 0.25).toFixed(2))))}
            disabled={scale <= 1}
          />
          <Action
            label="Zoom +"
            secondary
            theme={readerTheme}
            onPress={() => setScale((value) => Math.min(4, Number((value + 0.25).toFixed(2))))}
            disabled={scale >= 4}
          />
          <Action
            label="Fit"
            secondary
            theme={readerTheme}
            onPress={() => setScale(1)}
            disabled={scale === 1}
          />
          <Action
            label={marks.includes(page) ? 'Bookmarked ★' : 'Bookmark'}
            onPress={() => void bookmark()}
            disabled={busy}
            secondary={!marks.includes(page)}
            theme={readerTheme}
          />
          {marks.length > 0 && (
            <Action
              label="Next mark"
              secondary
              theme={readerTheme}
              onPress={() => pdf.current?.setPage(marks.find((value) => value > page) ?? marks[0])}
            />
          )}
          <Action
            label={!canSaveOffline ? 'Log in to save' : saved ? 'Downloaded ✓' : 'Download'}
            onPress={() => {
              if (!canSaveOffline) {
                onRequireSignIn?.();
                return;
              }
              void save();
            }}
            disabled={busy || (canSaveOffline && (saved || !online))}
            theme={readerTheme}
          />
        </ScrollView>

        {busy && <ActivityIndicator style={{ marginTop: 6 }} color={palette.accent} />}
        {!!notice && (
          <Text accessibilityLiveRegion="polite" style={[s.notice, { color: palette.bannerText }]}>
            {notice}
          </Text>
        )}
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', padding: 14, gap: 12, alignItems: 'center' },
  grow: { flex: 1 },
  title: { fontWeight: '800', fontSize: 15.5 },
  muted: { marginTop: 3, fontSize: 12, fontWeight: '600' },
  themeBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  themeBtnText: { fontSize: 17, fontWeight: '700' },
  pdf: { flex: 1, width: '100%' },
  footer: { paddingTop: 8, paddingBottom: 12 },
  progressTrack: { height: 4, marginHorizontal: 16, borderRadius: 99, overflow: 'hidden', marginBottom: 8 },
  progressFill: { height: '100%', borderRadius: 99 },
  counterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 10
  },
  counter: { fontWeight: '800', fontSize: 13.5 },
  zoomPct: { fontSize: 12, fontWeight: '700' },
  tools: { paddingHorizontal: 14, gap: 8 },
  notice: { paddingHorizontal: 16, lineHeight: 19, marginTop: 8, fontSize: 12.5, fontWeight: '600' }
});
