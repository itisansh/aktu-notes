import LoadingIndicator from '../components/LoadingIndicator';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Image, Platform, Pressable, StatusBar, StyleSheet, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withTiming
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Action from '../components/Action';
import IconButton from '../components/IconButton';
import { ReaderFullscreenExit, ReaderHeader, ReaderToolbar } from '../components/ReaderChrome';
import { ChatIcon, ChevronIcon, DownloadIcon, FullscreenIcon, MoonIcon, SunIcon, ZoomIcon } from '../components/StudyArtwork';
import { useChatGptSharing, useReaderControls, useReaderKeepAwake } from '../services/reader-native';
import { Text } from '../components/Typography';
import { pyqPreviewUrl } from '../services/api';
import { libraryStore } from '../services/library-store';
import { setReaderRotation } from '../services/reader-orientation';
import { getTheme } from '../services/theme';
import type { ThemeMode, ThemePalette } from '../services/theme';
import type { ReadableMaterial } from '../services/types';

const PYQ_MIN_ZOOM = 1;
const PYQ_MAX_ZOOM = 3.5;
const PYQ_DOUBLE_TAP_ZOOM = 2.0;
const PYQ_ZOOM_STEP = 0.5;
const PAGE_GAP = 12;
const CONTENT_PAD = 12;
const DEFAULT_RATIO = 1.414;

function clampWorklet(value: number, min: number, max: number): number {
  'worklet';
  return Math.max(min, Math.min(max, value));
}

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
  const insets = useSafeAreaInsets();
  const stableInsetsRef = useRef({ top: Math.max(insets.top, 24), bottom: Math.max(insets.bottom, 16) });
  if (insets.top > 0) stableInsetsRef.current.top = Math.max(stableInsetsRef.current.top, insets.top);
  if (insets.bottom > 0) stableInsetsRef.current.bottom = Math.max(stableInsetsRef.current.bottom, insets.bottom);
  const fullscreenTopPad = Math.max(stableInsetsRef.current.top, 24);
  const fullscreenBottomPad = Math.max(stableInsetsRef.current.bottom, 18);

  const [readerTheme, setReaderTheme] = useState<ThemeMode>(theme);
  const palette = getTheme(readerTheme);
  const isDark = readerTheme === 'dark';

  const [initialPage, setInitialPage] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [zoomUi, setZoomUi] = useState(PYQ_MIN_ZOOM);
  const { fullscreen, setFullscreen, toggleFullscreen } = useReaderControls();
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [ratios, setRatios] = useState<Record<number, number>>({});
  const [canRotate, setCanRotate] = useState(false);

  useReaderKeepAwake(initialPage !== null);
  const chatGptAvailable = useChatGptSharing();

  const currentPage = useRef(1);
  const restoredInitial = useRef(false);
  const loaded = useRef(new Set<number>());
  const prefetched = useRef(new Set<number>());
  const saved = useRef(Promise.resolve());
  const leaving = useRef(false);

  const stageW = stageSize.width;
  const stageH = stageSize.height;
  const pageCount = Math.max(1, Math.floor(material.pageCount || 1));
  const pages = useMemo(() => Array.from({ length: pageCount }, (_, index) => index + 1), [pageCount]);
  const basePageWidth = Math.max(1, stageW - 24);

  const { layouts, docHeight } = useMemo(() => {
    let offset = CONTENT_PAD;
    const items = pages.map(number => {
      const length = basePageWidth * (ratios[number] || DEFAULT_RATIO);
      const layout = { number, length, offset };
      offset += length + PAGE_GAP;
      return layout;
    });
    const total = pages.length > 0 ? offset - PAGE_GAP + CONTENT_PAD : CONTENT_PAD * 2;
    return { layouts: items, docHeight: Math.max(1, total) };
  }, [pages, basePageWidth, ratios]);

  const layoutsRef = useRef(layouts);
  layoutsRef.current = layouts;
  const stageSizeRef = useRef(stageSize);
  stageSizeRef.current = stageSize;

  // UI-thread transform shared values (explicit top-left coordinate space)
  const scale = useSharedValue(PYQ_MIN_ZOOM);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const stageWSV = useSharedValue(0);
  const stageHSV = useSharedValue(0);
  const docHeightSV = useSharedValue(1);

  // Gesture scratch shared values
  const startScale = useSharedValue(PYQ_MIN_ZOOM);
  const startTx = useSharedValue(0);
  const startTy = useSharedValue(0);
  const startFocalContentX = useSharedValue(0);
  const startFocalContentY = useSharedValue(0);
  const lastSyncTy = useSharedValue(0);
  const isPinching = useSharedValue(false);

  useEffect(() => {
    stageWSV.value = stageW;
    stageHSV.value = stageH;
    docHeightSV.value = docHeight;
    if (stageW > 0 && stageH > 0) {
      const s = scale.value;
      const minTx = Math.min(0, stageW - stageW * s);
      const minTy = Math.min(0, stageH - docHeight * s);
      if (tx.value < minTx || tx.value > 0) tx.value = clampWorklet(tx.value, minTx, 0);
      if (ty.value < minTy || ty.value > 0) ty.value = clampWorklet(ty.value, minTy, 0);
    }
  }, [stageW, stageH, docHeight, stageWSV, stageHSV, docHeightSV, scale, tx, ty]);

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
    for (const num of targets) {
      if (num < 1 || num > pageCount || prefetched.current.has(num)) continue;
      prefetched.current.add(num);
      void Image.prefetch(pyqPreviewUrl(material._id, material.contentHash, num)).catch(() => {
        prefetched.current.delete(num);
      });
    }
  }, [initialPage, page, pageCount, material._id, material.contentHash]);

  useEffect(() => {
    if (!canRotate) return;
    setReaderRotation(true);
    return () => setReaderRotation(false);
  }, [canRotate]);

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
  }, [close, fullscreen, setFullscreen]);

  const syncVisiblePageFromOffset = useCallback((tyVal: number, sVal: number) => {
    if (leaving.current) return;
    const list = layoutsRef.current;
    const h = stageSizeRef.current.height;
    if (list.length === 0 || h <= 0) return;
    const contentY = (-tyVal + h * 0.35) / Math.max(PYQ_MIN_ZOOM, sVal);
    let next = list[list.length - 1].number;
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i];
      if (contentY < item.offset + item.length + PAGE_GAP * 0.5) {
        next = item.number;
        break;
      }
    }
    if (next !== currentPage.current) {
      currentPage.current = next;
      setPage(next);
      persistPage(next);
    }
  }, [persistPage]);

  const syncZoomUi = useCallback((nextScale: number) => {
    setZoomUi(Math.round(nextScale * 100) / 100);
  }, []);

  // Restore initial page offset once both initialPage and stage layout are ready
  useEffect(() => {
    if (restoredInitial.current || initialPage === null || stageW <= 0 || stageH <= 0) return;
    restoredInitial.current = true;
    const target = layoutsRef.current[Math.max(0, Math.min(layoutsRef.current.length - 1, initialPage - 1))];
    if (!target) return;
    const minTy = Math.min(0, stageH - docHeight);
    ty.value = clampWorklet(-(target.offset - CONTENT_PAD), minTy, 0);
    lastSyncTy.value = ty.value;
  }, [initialPage, stageW, stageH, docHeight, ty, lastSyncTy]);

  const composedGesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .onStart((event) => {
        'worklet';
        isPinching.value = true;
        cancelAnimation(scale);
        cancelAnimation(tx);
        cancelAnimation(ty);
        startScale.value = scale.value;
        startTx.value = tx.value;
        startTy.value = ty.value;
        startFocalContentX.value = (event.focalX - startTx.value) / Math.max(0.01, startScale.value);
        startFocalContentY.value = (event.focalY - startTy.value) / Math.max(0.01, startScale.value);
      })
      .onUpdate((event) => {
        'worklet';
        const w = stageWSV.value;
        const h = stageHSV.value;
        const dh = docHeightSV.value;
        const nextScale = clampWorklet(startScale.value * event.scale, PYQ_MIN_ZOOM, PYQ_MAX_ZOOM);
        const rawTx = event.focalX - startFocalContentX.value * nextScale;
        const rawTy = event.focalY - startFocalContentY.value * nextScale;
        const minTx = Math.min(0, w - w * nextScale);
        const minTy = Math.min(0, h - dh * nextScale);
        scale.value = nextScale;
        tx.value = clampWorklet(rawTx, minTx, 0);
        ty.value = clampWorklet(rawTy, minTy, 0);
      })
      .onEnd(() => {
        'worklet';
        runOnJS(syncZoomUi)(scale.value);
        runOnJS(syncVisiblePageFromOffset)(ty.value, scale.value);
      })
      .onFinalize(() => {
        'worklet';
        isPinching.value = false;
      });

    const pan = Gesture.Pan()
      .minPointers(1)
      .maxPointers(1)
      .minDistance(4)
      .onStart(() => {
        'worklet';
        if (isPinching.value) return;
        cancelAnimation(tx);
        cancelAnimation(ty);
        startTx.value = tx.value;
        startTy.value = ty.value;
      })
      .onUpdate((event) => {
        'worklet';
        if (isPinching.value) return;
        const s = scale.value;
        const w = stageWSV.value;
        const h = stageHSV.value;
        const dh = docHeightSV.value;
        const minTx = Math.min(0, w - w * s);
        const minTy = Math.min(0, h - dh * s);
        if (s > 1.01) {
          tx.value = clampWorklet(startTx.value + event.translationX, minTx, 0);
        } else {
          tx.value = 0;
        }
        ty.value = clampWorklet(startTy.value + event.translationY, minTy, 0);
        if (Math.abs(ty.value - lastSyncTy.value) > 120) {
          lastSyncTy.value = ty.value;
          runOnJS(syncVisiblePageFromOffset)(ty.value, s);
        }
      })
      .onEnd((event) => {
        'worklet';
        if (isPinching.value) return;
        const s = scale.value;
        const w = stageWSV.value;
        const h = stageHSV.value;
        const dh = docHeightSV.value;
        const minTx = Math.min(0, w - w * s);
        const minTy = Math.min(0, h - dh * s);
        if (s > 1.01 && Math.abs(event.velocityX) > 40) {
          tx.value = withDecay({
            velocity: event.velocityX,
            clamp: [minTx, 0],
            deceleration: 0.996
          });
        }
        if (Math.abs(event.velocityY) > 40) {
          ty.value = withDecay(
            {
              velocity: event.velocityY,
              clamp: [minTy, 0],
              deceleration: 0.996
            },
            (finished) => {
              'worklet';
              if (finished) {
                runOnJS(syncVisiblePageFromOffset)(ty.value, scale.value);
              }
            }
          );
        }
        runOnJS(syncVisiblePageFromOffset)(ty.value, s);
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .maxDuration(250)
      .onEnd((event, success) => {
        'worklet';
        if (!success) return;
        const w = stageWSV.value;
        const h = stageHSV.value;
        const dh = docHeightSV.value;
        const curScale = scale.value;
        const targetScale = curScale > 1.05 ? PYQ_MIN_ZOOM : PYQ_DOUBLE_TAP_ZOOM;
        const contentX = (event.x - tx.value) / Math.max(0.01, curScale);
        const contentY = (event.y - ty.value) / Math.max(0.01, curScale);
        const minTx = Math.min(0, w - w * targetScale);
        const minTy = Math.min(0, h - dh * targetScale);
        const targetTx = clampWorklet(event.x - contentX * targetScale, minTx, 0);
        const targetTy = clampWorklet(event.y - contentY * targetScale, minTy, 0);
        scale.value = withTiming(targetScale, { duration: 220 });
        tx.value = withTiming(targetTx, { duration: 220 });
        ty.value = withTiming(targetTy, { duration: 220 }, (finished) => {
          'worklet';
          if (finished) {
            runOnJS(syncVisiblePageFromOffset)(ty.value, scale.value);
          }
        });
        runOnJS(syncZoomUi)(targetScale);
      });

    const singleTap = Gesture.Tap()
      .numberOfTaps(1)
      .maxDuration(250)
      .onEnd((_, success) => {
        'worklet';
        if (!success) return;
        runOnJS(toggleFullscreen)();
      });

    return Gesture.Simultaneous(pinch, pan, Gesture.Exclusive(doubleTap, singleTap));
  }, [
    scale, tx, ty, stageWSV, stageHSV, docHeightSV,
    startScale, startTx, startTy, startFocalContentX, startFocalContentY, lastSyncTy, isPinching,
    syncZoomUi, syncVisiblePageFromOffset, toggleFullscreen
  ]);

  const canvasStyle = useAnimatedStyle(() => {
    const sVal = scale.value;
    const w = stageWSV.value;
    const dh = docHeightSV.value;
    return {
      transform: [
        { translateX: tx.value + (sVal - 1) * (w / 2) },
        { translateY: ty.value + (sVal - 1) * (dh / 2) },
        { scale: sVal }
      ]
    };
  });

  const handleStageLayout = useCallback((event: LayoutChangeEvent) => {
    const { width: w, height: h } = event.nativeEvent.layout;
    if (w <= 0 || h <= 0) return;
    setStageSize(prev => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
  }, []);

  const animateZoomBy = useCallback((delta: number) => {
    const w = stageSizeRef.current.width;
    const h = stageSizeRef.current.height;
    if (w <= 0 || h <= 0) return;
    const curScale = scale.value;
    const targetScale = Math.max(PYQ_MIN_ZOOM, Math.min(PYQ_MAX_ZOOM, Math.round((curScale + delta) * 100) / 100));
    if (Math.abs(targetScale - curScale) < 0.001) return;
    const cx = w / 2;
    const cy = h / 2;
    const contentX = (cx - tx.value) / Math.max(0.01, curScale);
    const contentY = (cy - ty.value) / Math.max(0.01, curScale);
    const dh = docHeightSV.value;
    const minTx = Math.min(0, w - w * targetScale);
    const minTy = Math.min(0, h - dh * targetScale);
    const targetTx = Math.max(minTx, Math.min(0, cx - contentX * targetScale));
    const targetTy = Math.max(minTy, Math.min(0, cy - contentY * targetScale));
    scale.value = withTiming(targetScale, { duration: 220 });
    tx.value = withTiming(targetTx, { duration: 220 });
    ty.value = withTiming(targetTy, { duration: 220 });
    setZoomUi(targetScale);
  }, [scale, tx, ty, docHeightSV]);

  const changePage = useCallback((next: number) => {
    const clamped = Math.max(1, Math.min(pageCount, next));
    const target = layoutsRef.current[clamped - 1];
    if (!target) return;
    const h = stageSizeRef.current.height;
    const dh = docHeightSV.value;
    const sVal = scale.value;
    const minTy = Math.min(0, h - dh * sVal);
    const targetTy = Math.max(minTy, Math.min(0, -(target.offset - CONTENT_PAD) * sVal));
    ty.value = withTiming(targetTy, { duration: 220 });
    lastSyncTy.value = targetTy;
    currentPage.current = clamped;
    setPage(clamped);
    persistPage(clamped);
  }, [pageCount, docHeightSV, scale, ty, lastSyncTy, persistPage]);

  const handlePageLoaded = useCallback((number: number, ratio: number) => {
    if (leaving.current) return;
    loaded.current.add(number);
    setCanRotate(true);
    setRatios(previous => previous[number] === ratio ? previous : { ...previous, [number]: ratio });
    if (currentPage.current === number) persistPage(number);
  }, [persistPage]);

  const canZoomOut = zoomUi > PYQ_MIN_ZOOM + 0.01;
  const canZoomIn = zoomUi < PYQ_MAX_ZOOM - 0.01;
  const minMounted = page - 2;
  const maxMounted = page + 3;

  return (
    <SafeAreaView edges={fullscreen ? [] : ['top', 'bottom', 'left', 'right']} style={[s.root, { backgroundColor: palette.panel }]}>
      <StatusBar hidden={Platform.OS === 'ios' && fullscreen} barStyle={isDark ? 'light-content' : 'dark-content'} />
      {!fullscreen && (
        <ReaderHeader title={material.title} subtitle="Free preview" palette={palette} onBack={close}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Toggle reader dark mode"
            onPress={() => setReaderTheme(mode => mode === 'dark' ? 'light' : 'dark')}
            style={({ pressed }) => [s.iconBtn, { backgroundColor: palette.cardAlt }, pressed && { opacity: 0.72 }]}
          >
            {isDark ? <SunIcon color={palette.text} size={18} /> : <MoonIcon color={palette.text} size={18} />}
          </Pressable>
          {material.guestAccessible ? (
            <IconButton label="Download PDF" palette={palette} disabled={busy} onPress={onDownload}
              icon={color => <DownloadIcon color={color} />} />
          ) : (
            <Action label="Sign in to export" secondary shape="pill" theme={readerTheme} onPress={() => {
              close();
              onRequireSignIn();
            }} />
          )}
        </ReaderHeader>
      )}

      <View
        style={[
          s.stageOuter,
          { backgroundColor: palette.panel },
          fullscreen && { paddingTop: fullscreenTopPad, paddingBottom: fullscreenBottomPad }
        ]}
      >
        <View style={s.stage} onLayout={handleStageLayout}>
          {initialPage === null || stageW <= 0 || stageH <= 0 ? (
            <View style={s.center}><LoadingIndicator accessibilityLabel="Loading question paper" color={palette.accent} /></View>
          ) : (
            <GestureDetector gesture={composedGesture}>
              <Animated.View style={[s.canvas, { width: stageW, height: docHeight }, canvasStyle]}>
                {layouts.map((item, idx) => {
                  const shouldMount = item.number >= minMounted && item.number <= maxMounted;
                  return (
                    <View key={item.number} style={{ marginTop: idx === 0 ? CONTENT_PAD : PAGE_GAP, height: item.length, alignItems: 'center' }}>
                      {shouldMount ? (
                        <PreviewPage
                          material={material}
                          number={item.number}
                          width={basePageWidth}
                          height={item.length}
                          palette={palette}
                          theme={readerTheme}
                          onLoaded={handlePageLoaded}
                        />
                      ) : (
                        <View style={[s.placeholder, { width: basePageWidth, height: item.length, backgroundColor: palette.cardAlt }]} />
                      )}
                    </View>
                  );
                })}
              </Animated.View>
            </GestureDetector>
          )}
        </View>
      </View>

      {!fullscreen && (
        <ReaderToolbar palette={palette}>
          <IconButton label="Enter fullscreen" palette={palette} onPress={() => setFullscreen(true)}
            icon={color => <FullscreenIcon color={color} />} />
          <IconButton label="Previous page" palette={palette} disabled={initialPage === null || page <= 1}
            onPress={() => changePage(page - 1)} icon={color => <ChevronIcon direction="left" color={color} />} />
          <Text accessibilityLabel={`Page ${page} of ${pageCount}`} style={{ color: palette.text, fontVariant: ['tabular-nums'] }}>
            {initialPage === null ? '–' : page} / {pageCount}
          </Text>
          <IconButton label="Next page" palette={palette} disabled={initialPage === null || page >= pageCount}
            onPress={() => changePage(page + 1)} icon={color => <ChevronIcon direction="right" color={color} />} />
          <IconButton label="Zoom out" palette={palette} disabled={!canZoomOut}
            onPress={() => animateZoomBy(-PYQ_ZOOM_STEP)} icon={color => <ZoomIcon color={color} />} />
          <IconButton label="Zoom in" palette={palette} disabled={!canZoomIn}
            onPress={() => animateZoomBy(PYQ_ZOOM_STEP)} icon={color => <ZoomIcon increase color={color} />} />
          {chatGptAvailable && material.guestAccessible && (
            <IconButton label="Share PDF with ChatGPT" palette={palette}
              disabled={busy} onPress={onChatGpt} icon={color => <ChatIcon color={color} />} />
          )}
        </ReaderToolbar>
      )}

      {(busy || !!notice) && (
        <View pointerEvents={busy ? 'auto' : 'none'} style={s.transferFloat}>
          <View style={[s.transferPill, { backgroundColor: palette.card, borderColor: palette.line }]}>
            {busy ? (
              <>
                <LoadingIndicator size="small" color={palette.accent} />
                <Text style={[s.transferText, { color: palette.text, fontVariant: ['tabular-nums'] }]}>
                  {`${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`}
                </Text>
                {onCancel && <Action label="Cancel" secondary shape="pill" theme={readerTheme} onPress={onCancel} />}
              </>
            ) : (
              <Text accessibilityLiveRegion="polite" style={[s.transferText, { color: palette.bannerText }]}>
                {notice}
              </Text>
            )}
          </View>
        </View>
      )}

      {fullscreen && (
        <ReaderFullscreenExit
          palette={palette}
          bottomOffset={fullscreenBottomPad}
          onPress={() => setFullscreen(false)}
        />
      )}
    </SafeAreaView>
  );
}

function PreviewPage({ material, number, width, height, palette, theme, onLoaded }: {
  material: ReadableMaterial;
  number: number;
  width: number;
  height: number;
  palette: ThemePalette;
  theme: ThemeMode;
  onLoaded: (number: number, ratio: number) => void;
}) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const source = useMemo(() => ({ uri: pyqPreviewUrl(material._id, material.contentHash, number) }),
    [material._id, material.contentHash, number]);
  return (
    <View style={[{ width, height, overflow: 'hidden' }, theme === 'dark' && s.darkPageFrame]}>
      {failed ? (
        <View style={s.center}>
          <Text style={{ color: palette.text }}>Could not load page {number}.</Text>
          <Action label="Retry" theme={theme} onPress={() => { setFailed(false); setAttempt(value => value + 1); }} />
        </View>
      ) : (
        <Image
          key={attempt}
          accessible
          accessibilityLabel={`Question paper page ${number} of ${material.pageCount}`}
          resizeMode="contain"
          source={source}
          style={{ width, height }}
          onError={() => setFailed(true)}
          onLoad={event => {
            const image = event.nativeEvent.source;
            setReady(true);
            onLoaded(number, image.width > 0 && image.height > 0 ? image.height / image.width : DEFAULT_RATIO);
          }}
        />
      )}
      {theme === 'dark' && ready && !failed && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, s.darkPageVeil]} />
      )}
      {!ready && !failed && (
        <LoadingIndicator
          accessibilityLabel={`Loading question paper page ${number}`}
          color={palette.accent}
          style={s.loading}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  stageOuter: { flex: 1 },
  stage: { flex: 1, overflow: 'hidden' },
  canvas: { alignItems: 'center' },
  placeholder: { borderRadius: 2 },
  darkPageFrame: { borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.08)', borderRadius: 6 },
  darkPageVeil: { backgroundColor: 'rgba(10, 12, 16, 0.24)' },
  loading: { position: 'absolute', alignSelf: 'center', top: 36 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10, padding: 16 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center'
  },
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
