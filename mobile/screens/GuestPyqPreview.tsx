import LoadingIndicator from '../components/LoadingIndicator';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, FlatList, Image, Platform, ScrollView, StatusBar, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { ViewToken } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import Action from '../components/Action';
import IconButton from '../components/IconButton';
import { ReaderFullscreenExit, ReaderHeader, ReaderToolbar } from '../components/ReaderChrome';
import { ChatIcon, ChevronIcon, DownloadIcon, FullscreenIcon, ZoomIcon } from '../components/StudyArtwork';
import { useChatGptSharing, useReaderFullscreen, useReaderKeepAwake } from '../services/reader-native';
import { Text } from '../components/Typography';
import { pyqPreviewUrl } from '../services/api';
import { libraryStore } from '../services/library-store';
import { clampReaderZoom, DEFAULT_READER_ZOOM, MAX_READER_ZOOM, MIN_READER_ZOOM } from '../services/reader-controls';
import { setReaderRotation } from '../services/reader-orientation';
import { getTheme } from '../services/theme';
import type { ThemeMode, ThemePalette } from '../services/theme';
import type { ReadableMaterial } from '../services/types';

export default function GuestPyqPreview({
  material, owner, theme, onClose, onRequireSignIn, onDownload, onChatGpt,
  busy = false, fraction = 0, notice = '', onCancel
}: {
  material: ReadableMaterial;
  owner: string;
  theme: ThemeMode;
  onClose: (savedPosition: Promise<void>) => void;
  onRequireSignIn: () => void;
  onDownload: () => void;
  onChatGpt: () => void;
  busy?: boolean;
  fraction?: number;
  notice?: string;
  onCancel?: () => void;
}) {
  const palette = getTheme(theme);
  const { width } = useWindowDimensions();
  const [initialPage, setInitialPage] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(DEFAULT_READER_ZOOM);
  const baseZoom = useSharedValue(DEFAULT_READER_ZOOM);
  const pinchScale = useSharedValue(1);
  const [fullscreen, setFullscreen] = useState(false);
  useReaderFullscreen(fullscreen);
  useReaderKeepAwake(initialPage !== null);
  const chatGptAvailable = useChatGptSharing();
  const [ratios, setRatios] = useState<Record<number, number>>({});
  const [canRotate, setCanRotate] = useState(false);
  const list = useRef<FlatList<number>>(null);
  const currentPage = useRef(1);
  const loaded = useRef(new Set<number>());
  const prefetched = useRef(new Set<string>());
  const saved = useRef(Promise.resolve());
  const leaving = useRef(false);
  const viewability = useRef({ viewAreaCoveragePercentThreshold: 50 });
  const pageCount = Math.max(1, Math.floor(material.pageCount || 1));
  const pages = useMemo(() => Array.from({ length: pageCount }, (_, index) => index + 1), [pageCount]);
  const pageWidth = Math.max(1, width - 24) * zoom;
  const layouts = useMemo(() => {
    let offset = 12;
    return pages.map(number => {
      const length = pageWidth * (ratios[number] || 1.414);
      const layout = { length, offset, index: number - 1 };
      offset += length + 12;
      return layout;
    });
  }, [pages, pageWidth, ratios]);

  useEffect(() => {
    let active = true;
    void libraryStore().then(store => store.page(owner, material)).then(position => {
      if (!active) return;
      const restored = Math.max(1, Math.min(pageCount, position));
      currentPage.current = restored;
      setPage(restored);
      setInitialPage(restored);
    }).catch(() => { if (active) setInitialPage(1); });
    return () => { active = false; };
  }, [owner, material, pageCount]);

  useEffect(() => {
    prefetched.current.clear();
  }, [material._id, material.contentHash]);

  useEffect(() => {
    if (initialPage === null) return;
    const targets = [page + 1, page + 2, page - 1];
    for (const target of targets) {
      if (target < 1 || target > pageCount) continue;
      const url = pyqPreviewUrl(material._id, material.contentHash, target);
      if (prefetched.current.has(url)) continue;
      prefetched.current.add(url);
      void Image.prefetch(url).catch(() => {});
    }
  }, [initialPage, page, pageCount, material._id, material.contentHash]);

  useEffect(() => {
    if (!canRotate) return;
    setReaderRotation(true);
    return () => setReaderRotation(false);
  }, [canRotate]);

  useLayoutEffect(() => {
    baseZoom.value = zoom;
    pinchScale.value = 1;
  }, [zoom, baseZoom, pinchScale]);

  useEffect(() => {
    if (initialPage !== null && pages.length > 0) {
      const index = Math.max(0, Math.min(pages.length - 1, currentPage.current - 1));
      list.current?.scrollToIndex({ index, animated: false });
    }
  }, [width, zoom, initialPage, pages.length]);

  const commitZoom = useCallback((next: number) => {
    setZoom(clampReaderZoom(next));
  }, []);

  const zoomGesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .onUpdate((event) => {
        'worklet';
        const next = Math.max(MIN_READER_ZOOM, Math.min(MAX_READER_ZOOM, baseZoom.value * event.scale));
        pinchScale.value = next / Math.max(0.01, baseZoom.value);
      })
      .onFinalize((_, success) => {
        'worklet';
        if (!success) {
          pinchScale.value = withTiming(1, { duration: 120 });
          return;
        }
        const committed = Math.max(
          MIN_READER_ZOOM,
          Math.min(MAX_READER_ZOOM, Math.round(baseZoom.value * pinchScale.value * 100) / 100)
        );
        if (Math.abs(committed - baseZoom.value) < 0.01) {
          pinchScale.value = withTiming(1, { duration: 120 });
        } else {
          runOnJS(commitZoom)(committed);
        }
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .onEnd((_, success) => {
        'worklet';
        if (!success) return;
        const next = baseZoom.value > 1.05 ? DEFAULT_READER_ZOOM : 1.65;
        runOnJS(commitZoom)(next);
      });

    return Gesture.Simultaneous(pinch, doubleTap);
  }, [baseZoom, pinchScale, commitZoom]);

  const zoomStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pinchScale.value }]
  }));

  const persistPage = useCallback((number: number) => {
    if (leaving.current || !loaded.current.has(number)) return;
    saved.current = saved.current.catch(() => {}).then(async () => {
      const store = await libraryStore();
      await store.savePage(owner, material, number);
    }).catch(() => {});
  }, [owner, material]);

  const close = useCallback(() => {
    if (leaving.current) return;
    persistPage(currentPage.current);
    leaving.current = true;
    onClose(saved.current);
  }, [onClose, persistPage]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (fullscreen) setFullscreen(false);
      else close();
      return true;
    });
    return () => subscription.remove();
  }, [close, fullscreen]);

  const visibleChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken<number>[] }) => {
    const number = viewableItems[0]?.item;
    if (!number || leaving.current) return;
    currentPage.current = number;
    setPage(number);
    persistPage(number);
  }, [persistPage]);

  function changePage(next: number) {
    list.current?.scrollToIndex({ index: next - 1, animated: false });
  }

  return (
    <SafeAreaView edges={fullscreen ? [] : ['top', 'bottom', 'left', 'right']} style={[s.root, { backgroundColor: palette.panel }]}>
      <StatusBar hidden={Platform.OS === 'ios' && fullscreen} barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} />
      {!fullscreen && <ReaderHeader title={material.title} subtitle="Free preview" palette={palette} onBack={close}>
        {material.guestAccessible ? <IconButton label="Download PDF" palette={palette} disabled={busy} onPress={onDownload}
          icon={color => <DownloadIcon color={color} />} /> : <Action label="Sign in to export" secondary shape="pill" theme={theme} onPress={() => {
          close();
          onRequireSignIn();
        }} />}
      </ReaderHeader>}
      {initialPage === null ? (
        <View style={s.center}><LoadingIndicator accessibilityLabel="Loading question paper" color={palette.accent} /></View>
      ) : (
        <GestureDetector gesture={zoomGesture}>
          <Animated.View style={[s.stage, zoomStyle]}>
            <FlatList
              ref={list}
              data={pages}
              keyExtractor={number => String(number)}
              initialScrollIndex={Math.max(0, Math.min(pages.length - 1, initialPage - 1))}
              getItemLayout={(_, index) => layouts[index]}
              onScrollToIndexFailed={({ index }) => {
                if (pages.length > 0) {
                  list.current?.scrollToIndex({ index: Math.max(0, Math.min(pages.length - 1, index)), animated: false });
                }
              }}
              onViewableItemsChanged={visibleChanged}
              viewabilityConfig={viewability.current}
              initialNumToRender={3}
              maxToRenderPerBatch={3}
              windowSize={7}
              contentContainerStyle={s.preview}
              ItemSeparatorComponent={PageGap}
              renderItem={({ item: number }) => (
                <PreviewPage
                  material={material} number={number} width={pageWidth}
                  ratio={ratios[number] || 1.414} palette={palette} theme={theme}
                  onLoaded={ratio => {
                    if (leaving.current) return;
                    loaded.current.add(number);
                    setCanRotate(true);
                    setRatios(previous => previous[number] === ratio ? previous : { ...previous, [number]: ratio });
                    if (currentPage.current === number) persistPage(number);
                  }}
                />
              )}
            />
          </Animated.View>
        </GestureDetector>
      )}
      {!fullscreen && <ReaderToolbar palette={palette}>
        <IconButton label="Enter fullscreen" palette={palette} onPress={() => setFullscreen(true)}
          icon={color => <FullscreenIcon color={color} />} />
        <IconButton label="Previous page" palette={palette} disabled={initialPage === null || page <= 1}
          onPress={() => changePage(page - 1)} icon={color => <ChevronIcon direction="left" color={color} />} />
        <Text accessibilityLabel={`Page ${page} of ${pageCount}`} style={{ color: palette.text }}>
          {initialPage === null ? '–' : page} / {pageCount}
        </Text>
        <IconButton label="Next page" palette={palette} disabled={initialPage === null || page >= pageCount}
          onPress={() => changePage(page + 1)} icon={color => <ChevronIcon direction="right" color={color} />} />
        <IconButton label="Toggle page zoom" palette={palette} onPress={() => setZoom(value => value > 1.05 ? DEFAULT_READER_ZOOM : 1.65)}
          icon={color => <ZoomIcon increase={zoom <= 1.05} color={color} />} />
        {chatGptAvailable && material.guestAccessible && <IconButton label="Share PDF with ChatGPT" palette={palette}
          disabled={busy} onPress={onChatGpt} icon={color => <ChatIcon color={color} />} />}
      </ReaderToolbar>}
      {(busy || !!notice) && (
        <View pointerEvents={busy ? 'auto' : 'none'} style={s.transferFloat}>
          <View style={[s.transferPill, { backgroundColor: palette.card, borderColor: palette.line }]}>
            {busy ? (
              <>
                <LoadingIndicator size="small" color={palette.accent} />
                <Text style={[s.transferText, { color: palette.text }]}>
                  {`${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`}
                </Text>
                {onCancel && <Action label="Cancel" secondary shape="pill" theme={theme} onPress={onCancel} />}
              </>
            ) : (
              <Text accessibilityLiveRegion="polite" style={[s.transferText, { color: palette.bannerText }]}>
                {notice}
              </Text>
            )}
          </View>
        </View>
      )}
      {fullscreen && <ReaderFullscreenExit palette={palette} onPress={() => setFullscreen(false)} />}
    </SafeAreaView>
  );
}

function PageGap() { return <View style={{ height: 12 }} />; }

function PreviewPage({ material, number, width, ratio, palette, theme, onLoaded }: {
  material: ReadableMaterial; number: number; width: number; ratio: number;
  palette: ThemePalette; theme: ThemeMode; onLoaded: (ratio: number) => void;
}) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  return (
    <View style={{ height: width * ratio }}>
      {failed ? <View style={s.center}>
        <Text style={{ color: palette.text }}>Could not load page {number}.</Text>
        <Action label="Retry" theme={theme} onPress={() => { setFailed(false); setAttempt(value => value + 1); }} />
      </View> : <ScrollView horizontal centerContent contentContainerStyle={s.imageRow}>
        <Image key={attempt}
          accessible accessibilityLabel={`Question paper page ${number} of ${material.pageCount}`}
          resizeMode="contain"
          source={{ uri: pyqPreviewUrl(material._id, material.contentHash, number) }}
          style={{ width, height: width * ratio }}
          onError={() => setFailed(true)}
          onLoad={event => {
            const image = event.nativeEvent.source;
            setReady(true);
            onLoaded(image.width > 0 && image.height > 0 ? image.height / image.width : 1.414);
          }}
        />
      </ScrollView>}
      {!ready && !failed && <LoadingIndicator accessibilityLabel={`Loading question paper page ${number}`}
        color={palette.accent} style={s.loading} />}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  stage: { flex: 1, overflow: 'hidden' },
  preview: { padding: 12 },
  imageRow: { flexGrow: 1, justifyContent: 'center' },
  loading: { position: 'absolute', alignSelf: 'center', top: 36 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10, padding: 16 },
  transferFloat: {
    position: 'absolute',
    bottom: 76,
    left: 16,
    right: 16,
    alignItems: 'center'
  },
  transferPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    elevation: 6
  },
  transferText: { fontSize: 12.5, fontWeight: '700', textAlign: 'center' }
});
