import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Image, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Action from '../components/Action';
import IconButton from '../components/IconButton';
import { BackIcon, ChevronIcon, DownloadIcon, ZoomIcon } from '../components/StudyArtwork';
import { Text } from '../components/Typography';
import { pyqPreviewUrl } from '../services/api';
import { libraryStore } from '../services/library-store';
import { setReaderRotation } from '../services/reader-orientation';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';
import type { ReadableMaterial } from '../services/types';

export default function GuestPyqPreview({
  material, owner, theme, onClose, onRequireSignIn, onDownload
}: {
  material: ReadableMaterial;
  owner: string;
  theme: ThemeMode;
  onClose: (savedPosition: Promise<void>) => void;
  onRequireSignIn: () => void;
  onDownload: () => void;
}) {
  const palette = getTheme(theme);
  const { width } = useWindowDimensions();
  const [page, setPage] = useState<number | null>(null);
  const [loadedPage, setLoadedPage] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [ratio, setRatio] = useState(1.414);
  const [canRotate, setCanRotate] = useState(false);
  const saved = useRef(Promise.resolve());
  const leaving = useRef(false);

  useEffect(() => {
    let active = true;
    void libraryStore().then(store => store.page(owner, material)).then(position => {
      if (active) setPage(position);
    }).catch(() => { if (active) setPage(1); });
    return () => { active = false; };
  }, [owner, material]);

  useEffect(() => {
    if (!canRotate) return;
    setReaderRotation(true);
    return () => setReaderRotation(false);
  }, [canRotate]);

  const close = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    onClose(saved.current);
  }, [onClose]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; });
    return () => subscription.remove();
  }, [close]);

  function changePage(next: number) {
    setPage(next);
    setLoadedPage(null);
    setFailed(false);
    setZoom(1);
  }

  const pageWidth = Math.max(1, width - 24) * zoom;
  return (
    <SafeAreaView style={[s.root, { backgroundColor: palette.panel }]}>
      <View style={s.row}>
        <IconButton label="Back" palette={palette} onPress={close} icon={color => <BackIcon color={color} />} />
        <View style={s.grow}>
          <Text numberOfLines={1} style={{ color: palette.text, fontWeight: '800' }}>{material.title}</Text>
          <Text style={{ color: palette.muted }}>Free preview</Text>
        </View>
        {material.guestAccessible ? <IconButton label="Download PDF" palette={palette} onPress={onDownload}
          icon={color => <DownloadIcon color={color} />} /> : <Action label="Sign in to export" secondary shape="pill" theme={theme} onPress={() => {
          close();
          onRequireSignIn();
        }} />}
      </View>
      <View style={s.grow}>
        {failed ? (
          <View style={s.center}>
            <Text style={{ color: palette.text }}>Could not load this page.</Text>
            <Action label="Retry" theme={theme} onPress={() => { setFailed(false); setAttempt(value => value + 1); }} />
          </View>
        ) : (
          <ScrollView key={page} contentContainerStyle={s.preview}>
            {page !== null && (
              <ScrollView horizontal centerContent contentContainerStyle={s.imageRow}>
                <Image
                  key={`${page}:${attempt}`}
                  accessible
                  accessibilityLabel={`Question paper page ${page} of ${material.pageCount}`}
                  resizeMode="contain"
                  source={{ uri: pyqPreviewUrl(material._id, material.contentHash, page) }}
                  style={{ width: pageWidth, height: pageWidth * ratio }}
                  onError={() => setFailed(true)}
                  onLoad={event => {
                    if (leaving.current || loadedPage === page) return;
                    const image = event.nativeEvent.source;
                    if (image.width > 0 && image.height > 0) setRatio(image.height / image.width);
                    setLoadedPage(page);
                    setCanRotate(true);
                    saved.current = libraryStore().then(store => store.savePage(owner, material, page)).catch(() => {});
                  }}
                />
              </ScrollView>
            )}
          </ScrollView>
        )}
        {!failed && (page === null || loadedPage !== page) &&
          <ActivityIndicator accessibilityLabel="Loading question paper page" color={palette.accent} style={s.loading} />}
      </View>
      <View style={[s.row, s.controls]}>
        <IconButton label="Previous page" palette={palette} disabled={page === null || page <= 1}
          onPress={() => changePage((page ?? 1) - 1)} icon={color => <ChevronIcon direction="left" color={color} />} />
        <Text accessibilityLabel={`Page ${page ?? 1} of ${material.pageCount}`} style={{ color: palette.text }}>
          {page ?? '–'} / {material.pageCount}
        </Text>
        <IconButton label="Next page" palette={palette} disabled={page === null || page >= material.pageCount}
          onPress={() => changePage((page ?? 1) + 1)} icon={color => <ChevronIcon direction="right" color={color} />} />
        <IconButton label="Toggle page zoom" palette={palette} onPress={() => setZoom(value => value === 1 ? 1.65 : 1)}
          icon={color => <ZoomIcon increase={zoom === 1} color={color} />} />
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
  controls: { justifyContent: 'center' },
  preview: { padding: 12 },
  imageRow: { flexGrow: 1, justifyContent: 'center' },
  loading: { position: 'absolute', alignSelf: 'center', top: 36 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10, padding: 16 }
});
