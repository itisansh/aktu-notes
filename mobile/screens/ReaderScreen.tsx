import React, { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, BackHandler, Pressable, StatusBar, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Pdf from 'react-native-pdf';
import type { PdfRef } from 'react-native-pdf';
import Action from '../components/Action';
import { BackIcon, BookmarkIcon, DownloadedIcon, DownloadIcon } from '../components/StudyArtwork';
import { Text } from '../components/Typography';
import { downloads } from '../services/downloads';
import { libraryStore } from '../services/library-store';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';
import type { ReadableMaterial } from '../services/types';

class PdfErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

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
  const insets = useSafeAreaInsets();
  const pdf = useRef<PdfRef>(null);
  const currentPage = useRef(1);
  const restoredInitialPage = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [initialPage, setInitialPage] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(material.pageCount || 1);
  const [marks, setMarks] = useState<number[]>([]);
  const [scale, setScale] = useState(1);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [pdfFailed, setPdfFailed] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [readerTheme, setReaderTheme] = useState<ThemeMode>(appTheme);
  const palette = getTheme(readerTheme);
  const isDark = readerTheme === 'dark';
  const hudBg = isDark ? 'rgba(20, 21, 26, 0.92)' : 'rgba(255, 255, 255, 0.94)';
  const source = useMemo(
    () => ({ uri: path.startsWith('file://') ? path : `file://${path}`, cache: false }),
    [path]
  );

  useEffect(() => {
    let active = true;
    restoredInitialPage.current = false;
    setPdfFailed(false);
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

  const bookmark = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const store = await libraryStore();
      await store.toggleBookmark(owner, material, page);
      const next = await store.bookmarks(owner, material);
      setMarks(next);
      setNotice(next.includes(page) ? `Bookmarked page ${page}` : `Removed bookmark on page ${page}`);
    } catch {
      setNotice('Could not save the bookmark. Please try again.');
    } finally {
      setBusy(false);
    }
  }, [busy, owner, material, page]);

  const save = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setNotice('Saving for offline reading…');
    try {
      await (await downloads()).save(owner, material, () => {}, true);
      setSaved(true);
      setNotice('Saved in Library → Downloaded for offline reading.');
    } catch {
      setNotice('Could not save this download. Check your connection and storage.');
    } finally {
      setBusy(false);
    }
  }, [busy, owner, material]);

  const changed = useCallback(
    (value: number, count?: number) => {
      if (count && count > 0) setTotalPages(count);
      currentPage.current = value;
      setPage(value);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        void libraryStore()
          .then((store) => store.savePage(owner, material, value))
          .catch(() => setNotice('Could not save your reading position.'));
      }, 350);
    },
    [owner, material]
  );

  const pageCount = Math.max(1, totalPages || material.pageCount);
  const progressPct = Math.max(0, Math.min(100, Math.round((page / pageCount) * 100)));
  const bookmarked = marks.includes(page);

  const fallbackView = (
    <View style={[s.centerFallback, { backgroundColor: palette.panel }]}>
      <Text style={[s.fallbackTitle, { color: palette.text }]}>Could not open this PDF</Text>
      <Text style={[s.fallbackCopy, { color: palette.muted }]}>
        The file may be incomplete. Go back and try opening it again, or remove it from Library → Downloaded.
      </Text>
      <Action label="Go back" onPress={onClose} theme={readerTheme} />
    </View>
  );

  return (
    <View style={[s.root, { backgroundColor: palette.panel }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {initialPage === null ? (
        <View style={[s.centerFallback, { backgroundColor: palette.panel }]}>
          <ActivityIndicator size="large" accessibilityLabel="Loading PDF" color={palette.accent} />
        </View>
      ) : pdfFailed ? (
        fallbackView
      ) : (
        <PdfErrorBoundary fallback={fallbackView}>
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
            enableTextSelection={false}
            onPageChanged={changed}
            onPageSingleTap={() => setShowControls((visible) => !visible)}
            onError={() => {
              setPdfFailed(true);
              setNotice('This PDF could not be opened. Remove its download and try again.');
            }}
            onPressLink={() => setNotice('External links are unavailable in this reader.')}
            onLoadComplete={(count) => {
              if (count > 0) setTotalPages(count);
              if (!restoredInitialPage.current && initialPage > 1 && count > 0) {
                restoredInitialPage.current = true;
                pdf.current?.setPage(Math.min(initialPage, count));
              }
            }}
            style={[s.pdf, { backgroundColor: palette.panel }]}
          />
        </PdfErrorBoundary>
      )}

      {showControls && (
        <View pointerEvents="box-none" style={[s.topWrap, { paddingTop: insets.top + 8 }]}>
          <View style={[s.topBar, { backgroundColor: hudBg, borderColor: palette.line }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              disabled={busy}
              onPress={onClose}
              style={({ pressed }) => [s.iconBtn, { backgroundColor: palette.cardAlt }, pressed && { opacity: 0.72 }]}
            >
              <BackIcon color={palette.text} size={20} />
            </Pressable>

            <View style={s.grow}>
              <Text numberOfLines={1} style={[s.title, { color: palette.text }]}>
                {material.title}
              </Text>
              <Text numberOfLines={1} style={[s.subtitle, { color: palette.muted }]}>
                Page {page} of {pageCount} · {material.source}
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Toggle reader dark mode"
              onPress={() => setReaderTheme((mode) => (mode === 'dark' ? 'light' : 'dark'))}
              style={({ pressed }) => [s.iconBtn, { backgroundColor: palette.cardAlt }, pressed && { opacity: 0.72 }]}
            >
              <Text style={[s.themeGlyph, { color: palette.text }]}>
                {isDark ? '☀' : '☾'}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={bookmarked ? 'Remove bookmark' : 'Bookmark page'}
              disabled={busy}
              onPress={() => void bookmark()}
              style={({ pressed }) => [
                s.iconBtn,
                { backgroundColor: bookmarked ? palette.bannerBg : palette.cardAlt },
                pressed && { opacity: 0.72 }
              ]}
            >
              <BookmarkIcon color={bookmarked ? palette.accentStrong : palette.text} filled={bookmarked} size={18} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={!canSaveOffline ? 'Log in to save' : saved ? 'Saved offline' : 'Download for offline'}
              disabled={busy || (canSaveOffline && (saved || !online))}
              onPress={() => {
                if (!canSaveOffline) {
                  onRequireSignIn?.();
                  return;
                }
                void save();
              }}
              style={({ pressed }) => [
                s.iconBtn,
                { backgroundColor: saved ? 'rgba(22, 163, 74, 0.14)' : palette.cardAlt },
                (busy || (canSaveOffline && !saved && !online)) && { opacity: 0.45 },
                pressed && { opacity: 0.72 }
              ]}
            >
              {saved ? (
                <DownloadedIcon color={palette.greenInk} size={19} />
              ) : (
                <DownloadIcon color={palette.text} size={19} />
              )}
            </Pressable>
          </View>
        </View>
      )}

      <View pointerEvents="box-none" style={[s.bottomWrap, { paddingBottom: insets.bottom + 10 }]}>
        {!!notice && (
          <View style={[s.noticePill, { backgroundColor: hudBg, borderColor: palette.line }]}>
            <Text accessibilityLiveRegion="polite" style={[s.noticeText, { color: palette.bannerText }]}>
              {notice}
            </Text>
          </View>
        )}

        {showControls && !pdfFailed && (
          <View style={[s.bottomPill, { backgroundColor: hudBg, borderColor: palette.line }]}>
            <View style={s.bottomRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Zoom out"
                disabled={scale <= 1}
                onPress={() => setScale((value) => Math.max(1, Number((value - 0.25).toFixed(2))))}
                style={({ pressed }) => [
                  s.pillBtn,
                  { backgroundColor: palette.cardAlt },
                  scale <= 1 && s.disabled,
                  pressed && { opacity: 0.75 }
                ]}
              >
                <Text style={[s.pillBtnText, { color: palette.text }]}>−</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Reset zoom"
                disabled={scale === 1}
                onPress={() => setScale(1)}
                style={s.zoomLabelBtn}
              >
                <Text style={[s.zoomPct, { color: palette.text }]}>{Math.round(scale * 100)}%</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Zoom in"
                disabled={scale >= 4}
                onPress={() => setScale((value) => Math.min(4, Number((value + 0.25).toFixed(2))))}
                style={({ pressed }) => [
                  s.pillBtn,
                  { backgroundColor: palette.cardAlt },
                  scale >= 4 && s.disabled,
                  pressed && { opacity: 0.75 }
                ]}
              >
                <Text style={[s.pillBtnText, { color: palette.text }]}>+</Text>
              </Pressable>

              {marks.length > 0 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Next bookmark"
                  onPress={() => pdf.current?.setPage(marks.find((value) => value > page) ?? marks[0])}
                  style={({ pressed }) => [
                    s.markJumpBtn,
                    { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder },
                    pressed && { opacity: 0.75 }
                  ]}
                >
                  <Text style={[s.markJumpText, { color: palette.bannerText }]}>★ Next</Text>
                </Pressable>
              )}

              {busy && <ActivityIndicator size="small" color={palette.accent} style={{ marginLeft: 4 }} />}
            </View>

            <View style={[s.progressTrack, { backgroundColor: palette.line }]}>
              <View style={[s.progressFill, { width: `${progressPct}%`, backgroundColor: palette.accent }]} />
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  pdf: { flex: 1, width: '100%' },
  centerFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 12
  },
  fallbackTitle: { fontSize: 18, fontWeight: '800', textAlign: 'center' },
  fallbackCopy: { fontSize: 13.5, lineHeight: 20, textAlign: 'center', maxWidth: 300 },
  topWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 12
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    borderRadius: 18,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6
  },
  grow: { flex: 1, minWidth: 0, paddingHorizontal: 4 },
  title: { fontWeight: '800', fontSize: 14 },
  subtitle: { fontSize: 11.5, fontWeight: '600', marginTop: 1 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  themeGlyph: { fontSize: 16, fontWeight: '700' },
  bottomWrap: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 8
  },
  noticePill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 7,
    elevation: 4
  },
  noticeText: { fontSize: 12.5, fontWeight: '700', textAlign: 'center' },
  bottomPill: {
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 7,
    gap: 7,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6
  },
  bottomRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pillBtn: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center'
  },
  pillBtnText: { fontSize: 18, fontWeight: '700', lineHeight: 20 },
  zoomLabelBtn: { minWidth: 46, alignItems: 'center', justifyContent: 'center' },
  zoomPct: { fontSize: 12.5, fontWeight: '800' },
  markJumpBtn: {
    height: 34,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 11,
    alignItems: 'center',
    justifyContent: 'center'
  },
  markJumpText: { fontSize: 12, fontWeight: '800' },
  disabled: { opacity: 0.38 },
  progressTrack: { height: 3, borderRadius: 99, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 99 }
});
