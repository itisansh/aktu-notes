import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Pressable,
  StyleSheet,
  TurboModuleRegistry,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import type WebViewType from 'react-native-webview';
import type { ShouldStartLoadRequest, WebViewNavigation } from 'react-native-webview/lib/WebViewTypes';
import Action from '../components/Action';
import FallbackErrorBoundary from '../components/FallbackErrorBoundary';
import { Text } from '../components/Typography';
import {
  formatResourceHostLabel,
  isAllowedResourceUrl,
  isSafeResourceWebViewNavigationUrl,
  PAYMENT_WARNING_COPY,
  WEBVIEW_ERROR_COPY
} from '../services/resources';
import { getTheme } from '../services/theme';
import type { ThemeMode } from '../services/theme';

let cachedWebView: typeof WebViewType | null | undefined;

/**
 * Opens a safe HTTPS resource URL in the system browser, falling back to Expo WebBrowser.
 * Returns true when a browser handler succeeded.
 */
export async function openExternalResourceUrl(
  rawUrl: unknown,
  colors: { panel: string; ink: string }
): Promise<boolean> {
  if (typeof rawUrl !== 'string' || !isSafeResourceWebViewNavigationUrl(rawUrl)) return false;
  const targetUrl = rawUrl.trim();
  try {
    await Linking.openURL(targetUrl);
    return true;
  } catch {
    try {
      await WebBrowser.openBrowserAsync(targetUrl, {
        showTitle: true,
        enableDefaultShareMenuItem: true,
        toolbarColor: colors.panel,
        secondaryToolbarColor: colors.ink
      });
      return true;
    } catch {
      return false;
    }
  }
}

function getNativeWebViewComponent(): typeof WebViewType | null {
  if (cachedWebView !== undefined) return cachedWebView;
  try {
    const turbo = TurboModuleRegistry as { get?: (name: string) => unknown } | undefined;
    const hasNativeModule = typeof turbo?.get === 'function' && turbo.get('RNCWebViewModule') != null;
    if (!hasNativeModule) {
      cachedWebView = null;
      return null;
    }
    const mod = require('react-native-webview') as { default?: typeof WebViewType; WebView?: typeof WebViewType };
    cachedWebView = mod.WebView || mod.default || null;
    return cachedWebView;
  } catch {
    cachedWebView = null;
    return null;
  }
}

/**
 * Shared in-app WebView screen for approved v1 AKTU/official resource URLs.
 * Enforces an explicit URL allowlist, never injects JS or auto-fills inputs,
 * and shows an always-visible native toolbar above the WebView.
 */
export default function ResourceWebViewScreen({
  theme,
  title,
  url,
  note,
  isPayment = false,
  backLabel = '← Resources',
  onClose
}: {
  theme: ThemeMode;
  title: string;
  url: string;
  note?: string;
  isPayment?: boolean;
  backLabel?: string;
  onClose: () => void;
}) {
  const palette = getTheme(theme);
  const approvedInitialUrl = isAllowedResourceUrl(url);

  const [currentUrl, setCurrentUrl] = useState(() => (approvedInitialUrl ? url.trim() : ''));
  const [canGoBack, setCanGoBack] = useState(false);
  const [loading, setLoading] = useState(approvedInitialUrl);
  const [loadFailed, setLoadFailed] = useState(false);
  const [browserError, setBrowserError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const webViewRef = useRef<WebViewType | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const valid = isAllowedResourceUrl(url);
    setCurrentUrl(valid ? url.trim() : '');
    setCanGoBack(false);
    setLoading(valid);
    setLoadFailed(false);
    setBrowserError('');
    setReloadKey((n) => n + 1);
  }, [url]);

  const handleHardwareBack = useCallback(() => {
    if (canGoBack && webViewRef.current) {
      webViewRef.current.goBack();
      return true;
    }
    onClose();
    return true;
  }, [canGoBack, onClose]);

  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', handleHardwareBack);
    return () => {
      listener.remove();
    };
  }, [handleHardwareBack]);

  async function handleOpenInBrowser() {
    const targetUrl = isSafeResourceWebViewNavigationUrl(currentUrl)
      ? currentUrl
      : approvedInitialUrl
        ? url.trim()
        : '';
    if (!targetUrl) return;
    setBrowserError('');
    const opened = await openExternalResourceUrl(targetUrl, palette);
    if (!opened && mountedRef.current) {
      setBrowserError('Could not open an external browser on this device.');
    }
  }

  function handleWebViewBack() {
    if (canGoBack && webViewRef.current) {
      webViewRef.current.goBack();
    }
  }

  function handleReload() {
    if (!approvedInitialUrl) return;
    setBrowserError('');
    if (loadFailed || !WebViewComponent) {
      setLoadFailed(false);
      setLoading(true);
      setReloadKey((n) => n + 1);
      return;
    }
    setLoading(true);
    webViewRef.current?.reload();
  }

  function handleNavigationChange(nav: WebViewNavigation) {
    if (!mountedRef.current) return;
    setCanGoBack(Boolean(nav.canGoBack));
    if (nav.url && isSafeResourceWebViewNavigationUrl(nav.url)) {
      setCurrentUrl(nav.url);
    }
  }

  function handleShouldStartLoad(request: ShouldStartLoadRequest): boolean {
    return isSafeResourceWebViewNavigationUrl(request.url);
  }

  const WebViewComponent = getNativeWebViewComponent();
  const hostLabel = formatResourceHostLabel(currentUrl || url);

  if (!approvedInitialUrl) {
    return (
      <SafeAreaView edges={['top', 'bottom']} style={[s.root, { backgroundColor: palette.panel }]}>
        <View style={[s.topBar, { borderBottomColor: palette.lineSoft }]}>
          <Action label={backLabel} secondary theme={theme} onPress={onClose} />
          <View style={s.grow}>
            <Text numberOfLines={1} style={[s.title, { color: palette.text }]}>
              {title}
            </Text>
          </View>
        </View>
        <View style={[s.errorState, { backgroundColor: palette.panel }]}>
          <Text style={[s.errorTitle, { color: palette.text }]}>Link not allowed</Text>
          <Text style={[s.errorCopy, { color: palette.muted }]}>
            This resource URL is not on the approved AKTU links list and cannot be opened here.
          </Text>
          <View style={s.errorActions}>
            <Action label={backLabel} theme={theme} onPress={onClose} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const errorFallback = (
    <View style={[s.errorState, { backgroundColor: palette.panel }]}>
      <Text style={[s.errorTitle, { color: palette.text }]}>Unable to load page</Text>
      <Text style={[s.errorCopy, { color: palette.muted }]}>{WEBVIEW_ERROR_COPY}</Text>
      <View style={s.errorActions}>
        <Action label="Retry" theme={theme} onPress={handleReload} />
        <Action label="Open in Browser" secondary theme={theme} onPress={() => void handleOpenInBrowser()} />
      </View>
      {browserError ? (
        <Text style={[s.inlineError, { color: palette.danger }]}>{browserError}</Text>
      ) : null}
    </View>
  );

  const unavailableFallback = (
    <View style={[s.errorState, { backgroundColor: palette.panel }]}>
      <Text style={[s.errorTitle, { color: palette.text }]}>In-app viewer unavailable</Text>
      <Text style={[s.errorCopy, { color: palette.muted }]}>{WEBVIEW_ERROR_COPY}</Text>
      <View style={s.errorActions}>
        <Action label="Open in Browser" theme={theme} onPress={() => void handleOpenInBrowser()} />
        <Action label={backLabel} secondary theme={theme} onPress={onClose} />
      </View>
      {browserError ? (
        <Text style={[s.inlineError, { color: palette.danger }]}>{browserError}</Text>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[s.root, { backgroundColor: palette.panel }]}>
      <View style={[s.topBar, { borderBottomColor: palette.lineSoft }]}>
        <Action label={backLabel} secondary theme={theme} onPress={onClose} />
        <View style={s.grow}>
          <Text numberOfLines={1} style={[s.title, { color: palette.text }]}>
            {title}
          </Text>
          {hostLabel ? (
            <Text numberOfLines={1} style={[s.host, { color: palette.muted }]}>
              {hostLabel}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={[s.toolbar, { backgroundColor: palette.card, borderBottomColor: palette.lineSoft }]}>
        <Pressable
          accessibilityRole="button"
          disabled={!canGoBack}
          onPress={handleWebViewBack}
          style={({ pressed }) => [
            s.toolBtn,
            { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
            !canGoBack && s.toolBtnDisabled,
            pressed && canGoBack && { opacity: 0.78 }
          ]}
        >
          <Text numberOfLines={1} style={[s.toolBtnText, { color: palette.text }]}>
            ← Back
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={handleReload}
          style={({ pressed }) => [
            s.toolBtn,
            { backgroundColor: palette.cardAlt, borderColor: palette.lineSoft },
            pressed && { opacity: 0.78 }
          ]}
        >
          <Text numberOfLines={1} style={[s.toolBtnText, { color: palette.text }]}>
            Reload
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => void handleOpenInBrowser()}
          style={({ pressed }) => [
            s.toolBtn,
            s.toolBtnWide,
            { backgroundColor: palette.ink },
            pressed && { opacity: 0.82 }
          ]}
        >
          <Text numberOfLines={1} style={[s.toolBtnText, { color: palette.inkText }]}>
            Open in Browser
          </Text>
        </Pressable>
      </View>

      {isPayment ? (
        <View style={[s.warningBanner, { backgroundColor: palette.bannerBg, borderBottomColor: palette.bannerBorder }]}>
          <Text style={[s.warningText, { color: palette.bannerText }]}>{PAYMENT_WARNING_COPY}</Text>
        </View>
      ) : note ? (
        <View style={[s.noteBar, { backgroundColor: palette.cardAlt, borderBottomColor: palette.lineSoft }]}>
          <Text numberOfLines={2} style={[s.noteText, { color: palette.muted }]}>
            {note}
          </Text>
        </View>
      ) : null}

      {browserError && !loadFailed && WebViewComponent ? (
        <View style={[s.noteBar, { backgroundColor: palette.cardAlt, borderBottomColor: palette.lineSoft }]}>
          <Text style={[s.inlineError, { color: palette.danger }]}>{browserError}</Text>
        </View>
      ) : null}

      <View style={s.viewerWrap}>
        {!WebViewComponent ? (
          unavailableFallback
        ) : loadFailed ? (
          errorFallback
        ) : (
          <FallbackErrorBoundary key={`${url}:${reloadKey}`} fallback={errorFallback}>
            <WebViewComponent
              ref={webViewRef}
              key={`${url}:${reloadKey}`}
              source={{ uri: url.trim() }}
              style={s.webView}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              sharedCookiesEnabled={true}
              thirdPartyCookiesEnabled={true}
              setSupportMultipleWindows={false}
              mixedContentMode="never"
              allowsBackForwardNavigationGestures={true}
              onLoadStart={() => {
                if (!mountedRef.current) return;
                setLoading(true);
                setLoadFailed(false);
              }}
              onLoadEnd={(event) => {
                if (!mountedRef.current) return;
                setLoading(false);
                const loadedUrl = event.nativeEvent.url;
                if (loadedUrl && isSafeResourceWebViewNavigationUrl(loadedUrl)) {
                  setCurrentUrl(loadedUrl);
                }
              }}
              onNavigationStateChange={handleNavigationChange}
              onShouldStartLoadWithRequest={handleShouldStartLoad}
              onError={() => {
                if (!mountedRef.current) return;
                setLoading(false);
                setLoadFailed(true);
              }}
              onHttpError={(event) => {
                if (!mountedRef.current) return;
                if (event.nativeEvent.statusCode === 404 || event.nativeEvent.statusCode >= 500) {
                  setLoading(false);
                  setLoadFailed(true);
                }
              }}
              onRenderProcessGone={() => {
                if (!mountedRef.current) return;
                setLoading(false);
                setLoadFailed(true);
              }}
              onContentProcessDidTerminate={() => {
                if (!mountedRef.current) return;
                setLoading(false);
                setLoadFailed(true);
              }}
            />
            {loading ? (
              <View pointerEvents="none" style={[s.loadingPill, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
                <ActivityIndicator size="small" color={palette.accent} />
                <Text style={[s.loadingText, { color: palette.muted }]}>Loading page…</Text>
              </View>
            ) : null}
          </FallbackErrorBoundary>
        )}
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1
  },
  grow: {
    flex: 1,
    minWidth: 0
  },
  title: {
    fontSize: 15.5,
    fontWeight: '800'
  },
  host: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1
  },
  toolBtn: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  toolBtnWide: {
    flex: 1,
    borderWidth: 0
  },
  toolBtnDisabled: {
    opacity: 0.42
  },
  toolBtnText: {
    fontSize: 12.5,
    fontWeight: '700'
  },
  warningBanner: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: 1
  },
  warningText: {
    fontSize: 12.5,
    fontWeight: '700',
    lineHeight: 17
  },
  noteBar: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderBottomWidth: 1
  },
  noteText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17
  },
  viewerWrap: {
    flex: 1,
    position: 'relative'
  },
  webView: {
    flex: 1
  },
  loadingPill: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1
  },
  loadingText: {
    fontSize: 12.5,
    fontWeight: '700'
  },
  errorState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 12
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center'
  },
  errorCopy: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center'
  },
  errorActions: {
    width: '100%',
    gap: 10,
    marginTop: 6
  },
  inlineError: {
    fontSize: 12.5,
    fontWeight: '700',
    textAlign: 'center'
  }
});
