import LoadingIndicator from '../components/LoadingIndicator';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Pdf from 'react-native-pdf';
import type { PdfRef } from 'react-native-pdf';
import Action from '../components/Action';
import IconButton from '../components/IconButton';
import { ReaderFullscreenExit, ReaderHeader, ReaderToolbar } from '../components/ReaderChrome';
import FallbackErrorBoundary from '../components/FallbackErrorBoundary';
import { BookmarkIcon, ChatIcon, CloseIcon, DownloadedIcon, DownloadIcon, FullscreenIcon, MoonIcon, ShareIcon, SunIcon, ZoomIcon } from '../components/StudyArtwork';
import {
  configureAndroidPdfCache,
  setAndroidPdfNightMode,
  useChatGptSharing,
  useReaderFullscreen,
  useReaderKeepAwake
} from '../services/reader-native';
import { Text, TextInput } from '../components/Typography';
import { downloads } from '../services/downloads';
import { exportPyq } from '../services/pyq-export';
import type { PyqAction } from '../services/pyq-export';
import { libraryStore } from '../services/library-store';
import { formatSimpleMaterialTitle } from '../services/material-labels';
import { LibraryError } from '../services/types';
import {
  clampReaderZoom,
  DEFAULT_READER_ZOOM,
  MAX_READER_ZOOM,
  MIN_READER_ZOOM,
  pageFromSliderX,
  READER_ZOOM_STEP,
  sliderFractionForPage,
  stepReaderZoom,
  zoomControlState
} from '../services/reader-controls';
import { getTheme } from '../services/theme';
import { setReaderRotation } from '../services/reader-orientation';
import type { ThemeMode } from '../services/theme';
import type { ReadableMaterial } from '../services/types';

type PdfCanvasProps = {
  pdfRef: React.RefObject<PdfRef | null>;
  source: { uri: string; cache: boolean };
  initialPage: number;
  scale: number;
  backgroundColor: string;
  accentColor: string;
  textColor: string;
  onPageChanged: (page: number, count?: number) => void;
  onScaleChanged: (nextScale: number) => void;
  onPageSingleTap: () => void;
  onError: () => void;
  onPressLink: () => void;
  onLoadComplete: (count: number) => void;
};

const MemoPdfCanvas = React.memo(function MemoPdfCanvas({
  pdfRef,
  source,
  initialPage,
  scale,
  backgroundColor,
  accentColor,
  textColor,
  onPageChanged,
  onScaleChanged,
  onPageSingleTap,
  onError,
  onPressLink,
  onLoadComplete
}: PdfCanvasProps) {
  const pdfStyle = useMemo(() => [s.pdf, { backgroundColor }], [backgroundColor]);

  return (
    <Pdf
      ref={pdfRef}
      source={source}
      page={initialPage}
      horizontal={false}
      enablePaging={false}
      singlePage={false}
      fitPolicy={0}
      spacing={10}
      minScale={MIN_READER_ZOOM}
      maxScale={MAX_READER_ZOOM}
      scale={scale}
      enableDoubleTapZoom
      enableAnnotationRendering={false}
      renderActivityIndicator={(progress) => (
        <View style={{ alignItems: 'center', gap: 10 }}>
          <LoadingIndicator accessibilityLabel="Loading PDF" color={accentColor} />
          {typeof progress === 'number' && Number.isFinite(progress) && (
            <Text style={{ color: textColor, fontSize: 13, fontWeight: '700' }}>
              {`${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`}
            </Text>
          )}
        </View>
      )}
      trustAllCerts={false}
      enableTextSelection={false}
      onPageChanged={onPageChanged}
      onScaleChanged={onScaleChanged}
      onPageSingleTap={onPageSingleTap}
      onError={onError}
      onPressLink={onPressLink}
      onLoadComplete={onLoadComplete}
      style={pdfStyle}
    />
  );
});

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
  onRequireSignIn?: (savedPosition: Promise<void>) => void;
  appTheme?: ThemeMode;
  onClose: (savedPosition: Promise<void>) => void;
}) {
  const insets = useSafeAreaInsets();
  const stableInsetsRef = useRef({ top: Math.max(insets.top, 24), bottom: Math.max(insets.bottom, 16) });
  if (insets.top > 0) stableInsetsRef.current.top = Math.max(stableInsetsRef.current.top, insets.top);
  if (insets.bottom > 0) stableInsetsRef.current.bottom = Math.max(stableInsetsRef.current.bottom, insets.bottom);
  const fullscreenTopPad = Math.max(stableInsetsRef.current.top, 24);
  const fullscreenBottomPad = Math.max(stableInsetsRef.current.bottom, 18);
  const pdf = useRef<PdfRef>(null);
  const pyqTransfer = useRef<AbortController | null>(null);
  const currentPage = useRef(1);
  const hasOpenedPdf = useRef(false);
  const closing = useRef(false);
  const alive = useRef(true);
  const restoredInitialPage = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [initialPage, setInitialPage] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [scrubPage, setScrubPage] = useState<number | null>(null);
  const [totalPages, setTotalPages] = useState(material.pageCount || 1);
  const [marks, setMarks] = useState<number[]>([]);
  const [zoom, setZoom] = useState(DEFAULT_READER_ZOOM);
  const [buttonScale, setButtonScale] = useState(DEFAULT_READER_ZOOM);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [transferFraction, setTransferFraction] = useState(0);
  const [notice, setNotice] = useState('');
  const [pdfFailed, setPdfFailed] = useState(false);
  const [pdfReady, setPdfReady] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [jumpModalOpen, setJumpModalOpen] = useState(false);
  const [jumpInput, setJumpInput] = useState('');
  const [jumpError, setJumpError] = useState('');
  useReaderFullscreen(!showControls);
  useReaderKeepAwake(pdfReady && !pdfFailed);
  const chatGptAvailable = useChatGptSharing();
  const [readerTheme, setReaderTheme] = useState<ThemeMode>(appTheme);
  const initialPageRef = useRef(1);
  const lastScaleAt = useRef(0);
  const sliderWidthRef = useRef(0);
  const sliderStartXRef = useRef(0);
  const pageCountRef = useRef(material.pageCount || 1);
  const scrubTargetRef = useRef(1);
  const palette = getTheme(readerTheme);
  const isDark = readerTheme === 'dark';
  const isPyq = material.type === 'pyq';
  const hudBg = isDark ? 'rgba(0, 0, 0, 0.94)' : 'rgba(255, 255, 255, 0.94)';
  const source = useMemo(
    () => ({ uri: path.startsWith('file://') ? path : `file://${path}`, cache: false }),
    [path]
  );

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    configureAndroidPdfCache();
  }, []);

  useEffect(() => {
    if (!pdfReady || pdfFailed) return;
    void setAndroidPdfNightMode(isDark);
    const retry = setTimeout(() => {
      void setAndroidPdfNightMode(isDark);
    }, 120);
    return () => clearTimeout(retry);
  }, [pdfReady, pdfFailed, isDark]);

  useEffect(() => {
    if (!pdfReady || pdfFailed) return;
    setReaderRotation(true);
    return () => setReaderRotation(false);
  }, [pdfReady, pdfFailed]);

  useEffect(() => {
    if (!notice) return;
    const clearTimer = setTimeout(() => setNotice(''), 2600);
    return () => clearTimeout(clearTimer);
  }, [notice]);

  const persistReadingPosition = useCallback(() => {
    const position = currentPage.current;
    if (!hasOpenedPdf.current) return Promise.resolve();
    return libraryStore().then(store => store.savePage(owner, material, position));
  }, [owner, material]);

  const leaveReader = useCallback((leave = onClose) => {
    if (closing.current) return;
    closing.current = true;
    clearTimeout(timer.current);
    leave(persistReadingPosition());
  }, [onClose, persistReadingPosition]);

  const cancelTransfer = useCallback(() => {
    pyqTransfer.current?.abort();
    void downloads().then((manager) => manager.cancel(owner)).catch(() => {});
  }, [owner]);

  async function transferPyq(action: PyqAction) {
    if (busy || pyqTransfer.current || !online) return;
    if (!canSaveOffline) {
      if (onRequireSignIn) leaveReader(onRequireSignIn);
      return;
    }
    const controller = new AbortController();
    pyqTransfer.current = controller;
    setBusy(true);
    setTransferring(true);
    setTransferFraction(0);
    setNotice('');
    try {
      const result = await exportPyq(material, action, controller.signal, (value) => {
        if (alive.current && !controller.signal.aborted) setTransferFraction(value);
      });
      if (alive.current && !controller.signal.aborted) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        if (result === 'downloads') {
          setNotice('PDF saved in Downloads → AKTU Notes.');
        }
      }
    } catch (error) {
      if (alive.current) {
        setNotice(
          controller.signal.aborted
            ? 'Download cancelled.'
            : error instanceof Error ? error.message : 'Could not export this paper.'
        );
      }
    } finally {
      if (pyqTransfer.current === controller) pyqTransfer.current = null;
      if (alive.current) {
        setBusy(false);
        setTransferring(false);
      }
    }
  }

  useEffect(() => {
    let active = true;
    hasOpenedPdf.current = false;
    closing.current = false;
    restoredInitialPage.current = false;
    setPdfFailed(false);
    setPdfReady(false);
    Promise.all([libraryStore(), downloads()])
      .then(async ([store, manager]) => {
        const [last, bookmarks, entries] = await Promise.all([
          store.page(owner, material),
          store.bookmarks(owner, material),
          manager.list(owner)
        ]);
        if (active) {
          currentPage.current = last;
          initialPageRef.current = last;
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
          initialPageRef.current = 1;
          setInitialPage(1);
          setNotice('Could not restore your reading position.');
        }
      });
    return () => {
      active = false;
      pyqTransfer.current?.abort();
      clearTimeout(timer.current);
      if (!closing.current) void persistReadingPosition().catch(() => {});
      void downloads()
        .then((manager) => manager.release(owner, material))
        .catch(() => {});
    };
  }, [owner, material, persistReadingPosition]);

  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (jumpModalOpen) { setJumpModalOpen(false); setJumpError(''); return true; }
      if (!showControls) { setShowControls(true); return true; }
      if (!busy) leaveReader();
      return true;
    });
    return () => listener.remove();
  }, [busy, jumpModalOpen, leaveReader, showControls]);

  const toggleBookmarkForPage = useCallback(async (targetPage: number, removedOnly = false) => {
    if (busy) return;
    setBusy(true);
    try {
      const store = await libraryStore();
      await store.toggleBookmark(owner, material, targetPage);
      const next = await store.bookmarks(owner, material);
      void Haptics.selectionAsync().catch(() => {});
      setMarks(next);
      setNotice(
        removedOnly
          ? `Removed bookmark on page ${targetPage}`
          : next.includes(targetPage)
            ? `Bookmarked page ${targetPage}`
            : `Removed bookmark on page ${targetPage}`
      );
    } catch {
      setNotice(
        removedOnly
          ? 'Could not remove the bookmark. Please try again.'
          : 'Could not save the bookmark. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  }, [busy, owner, material]);

  const bookmark = useCallback(() => toggleBookmarkForPage(page), [toggleBookmarkForPage, page]);

  const save = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setTransferring(true);
    setTransferFraction(0);
    setNotice('Saving for offline reading…');
    try {
      await (await downloads()).save(
        owner,
        material,
        (value) => {
          if (alive.current) setTransferFraction(value);
        },
        true
      );
      if (alive.current) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setSaved(true);
        setNotice('Saved in Library → Downloaded for offline reading.');
      }
    } catch (error) {
      if (alive.current) {
        setNotice(
          error instanceof LibraryError && /cancel/i.test(error.message)
            ? 'Download cancelled.'
            : 'Could not save this download. Check your connection and storage.'
        );
      }
    } finally {
      if (alive.current) {
        setBusy(false);
        setTransferring(false);
      }
    }
  }, [busy, owner, material]);

  const changed = useCallback(
    (value: number, count?: number) => {
      if (closing.current) return;
      if (count && count > 0) setTotalPages(count);
      hasOpenedPdf.current = true;
      currentPage.current = value;
      setPage(value);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        void persistReadingPosition()
          .catch(() => setNotice('Could not save your reading position.'));
      }, 350);
    },
    [persistReadingPosition]
  );

  const pageCount = Math.max(1, totalPages || material.pageCount);
  pageCountRef.current = pageCount;
  const midPage = Math.max(1, Math.ceil(pageCount / 2));
  const displayPage = scrubPage ?? page;
  const progressPct = Math.max(0, Math.min(100, Math.round(sliderFractionForPage(displayPage, pageCount) * 100)));
  const bookmarked = marks.includes(page);
  const scrubBookmarked = scrubPage !== null && marks.includes(scrubPage);
  const { canZoomOut, canZoomIn } = zoomControlState(zoom);
  const headerTitle = useMemo(() => formatSimpleMaterialTitle(material), [material]);
  const sortedMarks = useMemo(() => [...marks].sort((a, b) => a - b), [marks]);

  const toggleTheme = useCallback(() => {
    void Haptics.selectionAsync().catch(() => {});
    setReaderTheme((mode) => (mode === 'dark' ? 'light' : 'dark'));
  }, []);

  const jumpToPage = useCallback(
    (target: number) => {
      const clamped = Math.max(1, Math.min(pageCountRef.current, Math.round(target)));
      void Haptics.selectionAsync().catch(() => {});
      currentPage.current = clamped;
      setPage(clamped);
      pdf.current?.setPage(clamped);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        void persistReadingPosition()
          .catch(() => setNotice('Could not save your reading position.'));
      }, 350);
    },
    [persistReadingPosition]
  );

  const openJumpSheet = useCallback(() => {
    setJumpInput(String(currentPage.current));
    setJumpError('');
    setJumpModalOpen(true);
  }, []);

  const closeJumpSheet = useCallback(() => {
    setJumpModalOpen(false);
    setJumpError('');
  }, []);

  const submitJump = useCallback(() => {
    const trimmed = jumpInput.trim();
    if (!/^-?\d+$/.test(trimmed)) {
      setJumpError(`Enter a page number between 1 and ${pageCountRef.current}.`);
      return;
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (!Number.isFinite(parsed)) {
      setJumpError(`Enter a page number between 1 and ${pageCountRef.current}.`);
      return;
    }
    const clamped = Math.max(1, Math.min(pageCountRef.current, parsed));
    setJumpModalOpen(false);
    setJumpError('');
    jumpToPage(clamped);
  }, [jumpInput, jumpToPage]);

  const cycleNextBookmark = useCallback(() => {
    if (sortedMarks.length === 0) return;
    const nextMark = sortedMarks.find((value) => value > currentPage.current) ?? sortedMarks[0];
    jumpToPage(nextMark);
  }, [sortedMarks, jumpToPage]);

  const applyButtonZoom = useCallback(
    (delta: number) => {
      const next = stepReaderZoom(zoom, delta);
      void Haptics.selectionAsync().catch(() => {});
      setZoom(next);
      setButtonScale((prev) => {
        if (prev !== next) return next;
        return next >= MAX_READER_ZOOM ? Number((next - 0.001).toFixed(3)) : Number((next + 0.001).toFixed(3));
      });
    },
    [zoom]
  );

  const handleScaleChanged = useCallback((nextScale: number) => {
    lastScaleAt.current = Date.now();
    setZoom(clampReaderZoom(nextScale));
  }, []);

  const handleSingleTap = useCallback(() => {
    if (Date.now() - lastScaleAt.current < 400) return;
    setShowControls((visible) => !visible);
  }, []);

  const handlePdfError = useCallback(() => {
    setPdfFailed(true);
    setNotice('This PDF could not be opened. Remove its download and try again.');
  }, []);

  const handlePressLink = useCallback(() => {
    setNotice('External links are unavailable in this reader.');
  }, []);

  const handleLoadComplete = useCallback((count: number) => {
    if (closing.current || count <= 0) return;
    hasOpenedPdf.current = true;
    setPdfReady(true);
    setTotalPages(count);
    const target = initialPageRef.current;
    if (!restoredInitialPage.current && target > 1) {
      restoredInitialPage.current = true;
      pdf.current?.setPage(Math.min(target, count));
    }
  }, []);

  const sliderPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => pageCountRef.current > 1,
      onMoveShouldSetPanResponder: () => pageCountRef.current > 1,
      onPanResponderGrant: (event) => {
        sliderStartXRef.current = event.nativeEvent.locationX;
        const target = pageFromSliderX(
          sliderStartXRef.current,
          sliderWidthRef.current,
          pageCountRef.current
        );
        scrubTargetRef.current = target;
        setScrubPage(target);
      },
      onPanResponderMove: (_, gestureState) => {
        const target = pageFromSliderX(
          sliderStartXRef.current + gestureState.dx,
          sliderWidthRef.current,
          pageCountRef.current
        );
        scrubTargetRef.current = target;
        setScrubPage(target);
      },
      onPanResponderRelease: () => {
        const target = scrubTargetRef.current;
        setScrubPage(null);
        void Haptics.selectionAsync().catch(() => {});
        currentPage.current = target;
        setPage(target);
        pdf.current?.setPage(target);
      },
      onPanResponderTerminate: () => {
        setScrubPage(null);
      }
    })
  ).current;

  const fallbackView = (
    <View style={[s.centerFallback, { backgroundColor: palette.panel }]}>
      <Text style={[s.fallbackTitle, { color: palette.text }]}>Could not open this PDF</Text>
      <Text style={[s.fallbackCopy, { color: palette.muted }]}>
        The file may be incomplete. Go back and try opening it again, or remove it from Library → Downloaded.
      </Text>
      <Action label="Go back" onPress={() => leaveReader()} theme={readerTheme} />
    </View>
  );

  return (
    <View
      style={[
        s.root,
        {
          backgroundColor: palette.panel,
          paddingTop: 0,
          paddingBottom: 0
        }
      ]}
    >
      <StatusBar hidden={Platform.OS === 'ios' && !showControls} barStyle={isDark ? 'light-content' : 'dark-content'} />

      {showControls && (
        <View style={[s.topWrap, { paddingTop: insets.top + 6 }]}>
          <ReaderHeader title={headerTitle} subtitle={material.source} palette={palette}
            disabled={busy} onBack={() => leaveReader()}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Toggle reader dark mode"
              onPress={toggleTheme}
              style={({ pressed }) => [s.iconBtn, { backgroundColor: palette.cardAlt }, pressed && { opacity: 0.72 }]}
            >
              {isDark ? <SunIcon color={palette.text} size={18} /> : <MoonIcon color={palette.text} size={18} />}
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
              accessibilityLabel={isPyq
                ? canSaveOffline ? 'Download PYQ PDF' : 'Sign in to download PYQ PDF'
                : !canSaveOffline ? 'Sign in to save offline' : saved ? 'Saved offline' : 'Download for offline reading'}
              disabled={busy || (isPyq ? !online : canSaveOffline && (saved || !online))}
              onPress={() => {
                if (isPyq) {
                  void transferPyq('download');
                  return;
                }
                if (!canSaveOffline) {
                  if (onRequireSignIn) leaveReader(onRequireSignIn);
                  return;
                }
                void save();
              }}
              style={({ pressed }) => [
                s.iconBtn,
                { backgroundColor: saved && !isPyq ? 'rgba(22, 163, 74, 0.14)' : palette.cardAlt },
                (busy || ((isPyq || canSaveOffline) && !online && !(saved && !isPyq))) && { opacity: 0.45 },
                pressed && { opacity: 0.72 }
              ]}
            >
              {saved && !isPyq ? (
                <DownloadedIcon color={palette.greenInk} size={19} />
              ) : (
                <DownloadIcon color={palette.text} size={19} />
              )}
            </Pressable>
          </ReaderHeader>
        </View>
      )}

      <View
        style={[
          s.pdfStage,
          { backgroundColor: palette.panel },
          !showControls && { paddingTop: fullscreenTopPad, paddingBottom: fullscreenBottomPad }
        ]}
      >
        {initialPage === null ? (
          <View style={[s.centerFallback, { backgroundColor: palette.panel }]}>
            <LoadingIndicator size="large" accessibilityLabel="Loading PDF" color={palette.accent} />
          </View>
        ) : pdfFailed ? (
          fallbackView
        ) : (
          <FallbackErrorBoundary fallback={fallbackView} onError={() => setPdfFailed(true)}>
            <MemoPdfCanvas
              pdfRef={pdf}
              source={source}
              initialPage={initialPage}
              scale={buttonScale}
              backgroundColor={palette.panel}
              accentColor={palette.accent}
              textColor={palette.text}
              onPageChanged={changed}
              onScaleChanged={handleScaleChanged}
              onPageSingleTap={handleSingleTap}
              onError={handlePdfError}
              onPressLink={handlePressLink}
              onLoadComplete={handleLoadComplete}
            />
          </FallbackErrorBoundary>
        )}

        {showControls && !pdfFailed && scrubPage !== null && (
          <View pointerEvents="none" style={s.scrubFloat}>
            <View style={[s.scrubPill, { backgroundColor: hudBg, borderColor: palette.line }]}>
              <Text style={[s.scrubText, { color: palette.text }]}>
                {`Page ${scrubPage} of ${pageCount}`}
              </Text>
              {scrubBookmarked && (
                <Text style={[s.scrubStar, { color: palette.accentStrong }]}>★</Text>
              )}
            </View>
          </View>
        )}

        {showControls && scrubPage === null && (transferring || !!notice) && (
          <View pointerEvents={transferring ? 'auto' : 'none'} style={s.noticeFloat}>
            <View style={[s.noticePill, s.noticeRow, { backgroundColor: hudBg, borderColor: palette.line }]}>
              {transferring ? (
                <>
                  <LoadingIndicator size="small" color={palette.accent} />
                  <Text style={[s.noticeText, { color: palette.text }]}>
                    {`${Math.round(Math.max(0, Math.min(1, transferFraction)) * 100)}%`}
                  </Text>
                  <Action label="Cancel" secondary shape="pill" theme={readerTheme} onPress={cancelTransfer} />
                </>
              ) : (
                <Text accessibilityLiveRegion="polite" style={[s.noticeText, { color: palette.bannerText }]}>
                  {notice}
                </Text>
              )}
            </View>
          </View>
        )}
      </View>

      {showControls && !pdfFailed && (
        <View style={[s.bottomWrap, { paddingBottom: Math.max(insets.bottom, 6) }]}>
          <ReaderToolbar palette={palette}>
            <IconButton label="Enter fullscreen" palette={palette} onPress={() => setShowControls(false)}
              icon={color => <FullscreenIcon color={color} />} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Zoom out"
              disabled={!canZoomOut}
              onPress={() => applyButtonZoom(-READER_ZOOM_STEP)}
              style={({ pressed }) => [
                s.miniBtn,
                { backgroundColor: palette.cardAlt },
                !canZoomOut && s.disabled,
                pressed && { opacity: 0.75 }
              ]}
            >
              <ZoomIcon color={palette.text} size={16} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Zoom in"
              disabled={!canZoomIn}
              onPress={() => applyButtonZoom(READER_ZOOM_STEP)}
              style={({ pressed }) => [
                s.miniBtn,
                { backgroundColor: palette.cardAlt },
                !canZoomIn && s.disabled,
                pressed && { opacity: 0.75 }
              ]}
            >
              <ZoomIcon increase color={palette.text} size={16} />
            </Pressable>

            {isPyq && (
              <IconButton
                label={canSaveOffline ? 'Share PYQ PDF' : 'Sign in to share PYQ PDF'}
                palette={palette}
                disabled={busy || !online}
                onPress={() => void transferPyq('share')}
                icon={color => <ShareIcon color={color} size={18} />}
              />
            )}
            {isPyq && chatGptAvailable && <IconButton label="Share PDF with ChatGPT" palette={palette}
              disabled={busy || !online} onPress={() => void transferPyq('chatgpt')}
              icon={color => <ChatIcon color={color} />} />}

            <View
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel={`Page bar, page ${displayPage} of ${pageCount}`}
              onLayout={(event) => {
                sliderWidthRef.current = event.nativeEvent.layout.width;
              }}
              {...sliderPan.panHandlers}
              style={s.sliderTouch}
            >
              <View pointerEvents="none" style={[s.sliderTrack, { backgroundColor: palette.line }]}>
                <View style={[s.sliderFill, { width: `${progressPct}%`, backgroundColor: palette.accent }]} />
              </View>
              {pageCount > 1 && (
                <View
                  pointerEvents="none"
                  style={[
                    s.sliderThumb,
                    {
                      left: `${progressPct}%`,
                      backgroundColor: palette.accent,
                      borderColor: palette.card
                    }
                  ]}
                />
              )}
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Page ${displayPage} of ${pageCount}. Open go to page and bookmarks`}
              hitSlop={6}
              onPress={openJumpSheet}
              style={({ pressed }) => [s.pageBadgeBtn, pressed && { opacity: 0.7 }]}
            >
              <Text style={[s.pageBadgeText, { color: palette.muted }]}>
                {displayPage}/{pageCount}
              </Text>
            </Pressable>

            {sortedMarks.length > 0 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${sortedMarks.length} bookmarks. Tap to manage, hold for next bookmark`}
                hitSlop={4}
                onPress={openJumpSheet}
                onLongPress={cycleNextBookmark}
                style={({ pressed }) => [
                  s.markJumpBtn,
                  { backgroundColor: palette.bannerBg, borderColor: palette.bannerBorder },
                  pressed && { opacity: 0.75 }
                ]}
              >
                <Text style={[s.markJumpText, { color: palette.bannerText }]}>
                  {`★${sortedMarks.length}`}
                </Text>
              </Pressable>
            )}

            {busy && !transferring && <LoadingIndicator size="small" color={palette.accent} />}
          </ReaderToolbar>
        </View>
      )}
      {!showControls && (
        <ReaderFullscreenExit
          palette={palette}
          bottomOffset={fullscreenBottomPad}
          onPress={() => setShowControls(true)}
        />
      )}

      <Modal
        visible={jumpModalOpen}
        transparent
        animationType="fade"
        onRequestClose={closeJumpSheet}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={s.sheetWrap}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close go to page sheet"
            onPress={closeJumpSheet}
            style={[s.sheetBackdrop, { backgroundColor: palette.overlay }]}
          />
          <View
            style={[
              s.sheetCard,
              {
                backgroundColor: palette.card,
                borderColor: palette.lineSoft,
                paddingBottom: Math.max(insets.bottom, 18)
              }
            ]}
          >
            <View style={s.sheetHeader}>
              <View>
                <Text style={[s.sheetTitle, { color: palette.text }]}>Go to Page</Text>
                <Text style={[s.sheetSub, { color: palette.muted }]}>{`Pages 1 – ${pageCount}`}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                onPress={closeJumpSheet}
                style={({ pressed }) => [
                  s.sheetCloseBtn,
                  { backgroundColor: palette.cardAlt },
                  pressed && { opacity: 0.72 }
                ]}
              >
                <CloseIcon color={palette.text} size={15} />
              </Pressable>
            </View>

            <View style={s.jumpRow}>
              <TextInput
                value={jumpInput}
                onChangeText={(value) => {
                  setJumpInput(value);
                  if (jumpError) setJumpError('');
                }}
                onSubmitEditing={submitJump}
                keyboardType="number-pad"
                returnKeyType="go"
                selectTextOnFocus
                maxLength={4}
                placeholder={`1 – ${pageCount}`}
                placeholderTextColor={palette.faint}
                accessibilityLabel="Page number"
                style={[
                  s.jumpInput,
                  {
                    backgroundColor: palette.cardAlt,
                    borderColor: jumpError ? palette.danger : palette.line,
                    color: palette.text
                  }
                ]}
              />
              <Action label="Go" shape="pill" theme={readerTheme} onPress={submitJump} />
            </View>

            {!!jumpError && (
              <Text accessibilityLiveRegion="polite" style={[s.jumpError, { color: palette.danger }]}>
                {jumpError}
              </Text>
            )}

            <View style={s.quickRow}>
              {[
                { label: 'First', target: 1 },
                { label: 'Mid', target: midPage },
                { label: 'Last', target: pageCount }
              ].map((item) => {
                const active = page === item.target;
                return (
                  <Pressable
                    key={item.label}
                    accessibilityRole="button"
                    accessibilityLabel={`Jump to ${item.label.toLowerCase()} page (${item.target})`}
                    onPress={() => {
                      closeJumpSheet();
                      jumpToPage(item.target);
                    }}
                    style={({ pressed }) => [
                      s.quickPill,
                      {
                        backgroundColor: active ? palette.bannerBg : palette.cardAlt,
                        borderColor: active ? palette.bannerBorder : palette.lineSoft
                      },
                      pressed && { opacity: 0.75 }
                    ]}
                  >
                    <Text
                      style={[
                        s.quickPillText,
                        { color: active ? palette.bannerText : palette.text }
                      ]}
                    >
                      {`${item.label} (${item.target})`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={[s.marksSection, { borderTopColor: palette.lineSoft }]}>
              <Text style={[s.marksHeading, { color: palette.text }]}>
                {`BOOKMARKS (${sortedMarks.length})`}
              </Text>
              {sortedMarks.length === 0 ? (
                <Text style={[s.marksEmpty, { color: palette.muted }]}>
                  No bookmarked pages yet. Tap the bookmark icon to save one.
                </Text>
              ) : (
                <ScrollView style={s.marksScroll} contentContainerStyle={s.marksList}>
                  {sortedMarks.map((mark) => {
                    const isCurrent = mark === page;
                    return (
                      <View
                        key={mark}
                        style={[
                          s.markRow,
                          {
                            backgroundColor: isCurrent ? palette.bannerBg : palette.cardAlt,
                            borderColor: isCurrent ? palette.bannerBorder : 'transparent'
                          }
                        ]}
                      >
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Jump to bookmarked page ${mark}`}
                          onPress={() => {
                            closeJumpSheet();
                            jumpToPage(mark);
                          }}
                          style={({ pressed }) => [s.markJumpTarget, pressed && { opacity: 0.72 }]}
                        >
                          <Text style={[s.markStar, { color: palette.accentStrong }]}>★</Text>
                          <Text style={[s.markLabel, { color: palette.text }]}>{`Page ${mark}`}</Text>
                          {isCurrent && (
                            <Text style={[s.markCurrent, { color: palette.bannerText }]}>Current</Text>
                          )}
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove bookmark on page ${mark}`}
                          disabled={busy}
                          hitSlop={6}
                          onPress={() => void toggleBookmarkForPage(mark, true)}
                          style={({ pressed }) => [
                            s.markRemoveBtn,
                            busy && s.disabled,
                            pressed && { opacity: 0.65 }
                          ]}
                        >
                          <CloseIcon color={palette.muted} size={14} />
                        </Pressable>
                      </View>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  pdfStage: { flex: 1, position: 'relative' },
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
  topWrap: { paddingBottom: 0 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center'
  },
  noticeFloat: {
    position: 'absolute',
    bottom: 10,
    left: 16,
    right: 16,
    alignItems: 'center'
  },
  noticePill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 6,
    elevation: 4
  },
  noticeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  noticeText: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  bottomWrap: { paddingTop: 0 },
  miniBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center'
  },
  sliderTouch: {
    flex: 1,
    height: 26,
    justifyContent: 'center',
    position: 'relative',
    marginHorizontal: 4
  },
  sliderTrack: { height: 4, borderRadius: 99, overflow: 'hidden' },
  sliderFill: { height: '100%', borderRadius: 99 },
  sliderThumb: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1.5,
    marginLeft: -6
  },
  scrubFloat: {
    position: 'absolute',
    bottom: 12,
    left: 16,
    right: 16,
    alignItems: 'center'
  },
  scrubPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 7,
    elevation: 5
  },
  scrubText: { fontSize: 12.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
  scrubStar: { fontSize: 13, fontWeight: '800' },
  pageBadgeBtn: {
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 6
  },
  pageBadgeText: { fontSize: 11.5, fontWeight: '800', minWidth: 32, textAlign: 'right', fontVariant: ['tabular-nums'] },
  markJumpBtn: {
    minWidth: 32,
    height: 26,
    paddingHorizontal: 7,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  markJumpText: { fontSize: 11.5, fontWeight: '800' },
  sheetWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFillObject
  },
  sheetCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 12,
    elevation: 10
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12
  },
  sheetTitle: { fontSize: 16, fontWeight: '800' },
  sheetSub: { fontSize: 12, fontWeight: '600', marginTop: 2 },
  sheetCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center'
  },
  jumpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  jumpInput: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
    fontWeight: '700'
  },
  jumpError: { fontSize: 12, fontWeight: '700' },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  quickPill: {
    flexGrow: 1,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    alignItems: 'center'
  },
  quickPillText: { fontSize: 12, fontWeight: '700' },
  marksSection: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    gap: 8
  },
  marksHeading: { fontSize: 13, fontWeight: '800' },
  marksEmpty: { fontSize: 12.5, lineHeight: 18 },
  marksScroll: { maxHeight: 200 },
  marksList: { gap: 6 },
  markRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 8
  },
  markJumpTarget: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2
  },
  markStar: { fontSize: 13, fontWeight: '800' },
  markLabel: { fontSize: 13, fontWeight: '700' },
  markCurrent: { fontSize: 11, fontWeight: '800', marginLeft: 'auto' },
  markRemoveBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center'
  },
  disabled: { opacity: 0.38 }
});
