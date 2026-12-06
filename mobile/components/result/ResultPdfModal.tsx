import React, { Component, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Pdf from 'react-native-pdf';
import Action from '../Action';
import { Text } from '../Typography';
import { buildResultPdfFilename, formatTempPdfExpiryBanner } from '../../services/result-pdf-helpers';
import { getTheme } from '../../services/theme';
import type { ThemeMode } from '../../services/theme';

class ResultPdfErrorBoundary extends Component<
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

/**
 * In-app viewer for ephemeral AKTU result marksheet PDFs with pinch/zoom, page counter, 6h expiry banner, and safe sharing.
 */
export default function ResultPdfModal({
  visible,
  theme,
  rollNo,
  filePath,
  expiresAt,
  sharing = false,
  shareNotice = '',
  onClose,
  onShare,
  onCheckOfficial
}: {
  visible: boolean;
  theme: ThemeMode;
  rollNo: string;
  filePath: string | null;
  expiresAt: string | null;
  sharing?: boolean;
  shareNotice?: string;
  onClose: () => void;
  onShare: () => void;
  onCheckOfficial: () => void;
}) {
  const palette = getTheme(theme);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [pdfFailed, setPdfFailed] = useState(false);

  useEffect(() => {
    setPage(1);
    setTotalPages(1);
    setPdfFailed(false);
  }, [filePath, visible]);

  const source = useMemo(() => {
    if (!filePath) return null;
    return { uri: filePath.startsWith('file://') ? filePath : `file://${filePath}`, cache: false };
  }, [filePath]);

  const filename = buildResultPdfFilename(rollNo);
  const expiryNotice = formatTempPdfExpiryBanner(expiresAt);

  const fallbackView = (
    <View style={[s.fallback, { backgroundColor: palette.panel }]}>
      <Text style={[s.fallbackTitle, { color: palette.text }]}>Could not display this marksheet PDF</Text>
      <Text style={[s.fallbackCopy, { color: palette.muted }]}>
        You can save/share the downloaded file directly or open the official AKTU OneView portal.
      </Text>
      <View style={s.fallbackActions}>
        <Action label="Share / Save PDF" theme={theme} onPress={onShare} disabled={sharing || !filePath} />
        <Action label="Check Official" secondary theme={theme} onPress={onCheckOfficial} />
      </View>
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[s.root, { backgroundColor: palette.panel }]}>
        <View style={[s.topBar, { borderBottomColor: palette.lineSoft }]}>
          <Action label="← Back" secondary theme={theme} onPress={onClose} />
          <View style={s.grow}>
            <Text numberOfLines={1} style={[s.title, { color: palette.text }]}>
              {filename}
            </Text>
            <Text style={[s.subTitle, { color: palette.muted }]}>
              Page {page} of {totalPages}
            </Text>
          </View>
        </View>

        <View style={[s.expiryBanner, { backgroundColor: palette.bannerBg, borderBottomColor: palette.bannerBorder }]}>
          <Text style={[s.expiryText, { color: palette.bannerText }]}>{expiryNotice}</Text>
        </View>

        {shareNotice ? (
          <View style={[s.shareBanner, { backgroundColor: palette.cardAlt, borderBottomColor: palette.lineSoft }]}>
            <Text accessibilityLiveRegion="polite" style={[s.shareNoticeText, { color: palette.text }]}>
              {shareNotice}
            </Text>
          </View>
        ) : null}

        <View style={s.viewerWrap}>
          {!source || pdfFailed ? (
            fallbackView
          ) : (
            <ResultPdfErrorBoundary key={source.uri} fallback={fallbackView}>
              <Pdf
                source={source}
                horizontal={false}
                enablePaging={false}
                singlePage={false}
                fitPolicy={0}
                minScale={1}
                maxScale={4}
                enableDoubleTapZoom
                trustAllCerts={false}
                onLoadComplete={(count) => {
                  if (count > 0) setTotalPages(count);
                }}
                onPageChanged={(nextPage, count) => {
                  setPage(nextPage);
                  if (count > 0) setTotalPages(count);
                }}
                onError={() => {
                  setPdfFailed(true);
                }}
                style={[s.pdf, { backgroundColor: palette.panel }]}
              />
            </ResultPdfErrorBoundary>
          )}
        </View>

        <View style={[s.bottomBar, { backgroundColor: palette.card, borderTopColor: palette.lineSoft }]}>
          <View style={s.half}>
            <Action
              label={sharing ? 'Preparing…' : 'Share PDF'}
              theme={theme}
              onPress={onShare}
              disabled={sharing || !filePath}
            />
          </View>
          <View style={s.half}>
            <Action label="Check Official" secondary theme={theme} onPress={onCheckOfficial} />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1
  },
  grow: {
    flex: 1,
    minWidth: 0
  },
  title: {
    fontSize: 15,
    fontWeight: '800'
  },
  subTitle: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1
  },
  expiryBanner: {
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 8
  },
  expiryText: {
    fontSize: 12.5,
    fontWeight: '700'
  },
  shareBanner: {
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 8
  },
  shareNoticeText: {
    fontSize: 12.5,
    fontWeight: '700'
  },
  viewerWrap: {
    flex: 1
  },
  pdf: {
    flex: 1
  },
  fallback: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 12
  },
  fallbackTitle: {
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center'
  },
  fallbackCopy: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center'
  },
  fallbackActions: {
    width: '100%',
    gap: 10,
    marginTop: 4
  },
  bottomBar: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1
  },
  half: {
    flex: 1
  }
});
