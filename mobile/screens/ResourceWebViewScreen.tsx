import LoadingIndicator from '../components/LoadingIndicator';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Linking,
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
import IconButton from '../components/IconButton';
import { BackIcon, ExternalLinkIcon, RefreshIcon } from '../components/StudyArtwork';
import { Text } from '../components/Typography';
import {
  formatResourceHostLabel,
  isAllowedResourceUrl,
  isSafeResourceWebViewNavigationUrl,
  OFFICIAL_RESULT_URL,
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
  preferBrowser = false,
  backLabel = 'Back',
  onClose
}: {
  theme: ThemeMode;
  title: string;
  url: string;
  note?: string;
  isPayment?: boolean;
  preferBrowser?: boolean;
  backLabel?: string;
  onClose: () => void;
}) {
  const palette = getTheme(theme);
  const approvedInitialUrl = isAllowedResourceUrl(url);

  const [currentUrl, setCurrentUrl] = useState(() => (approvedInitialUrl ? url.trim() : ''));
  const [canGoBack, setCanGoBack] = useState(false);
  const [loading, setLoading] = useState(approvedInitialUrl);
  const [loadFailed, setLoadFailed] = useState(false);
  const [browserMode, setBrowserMode] = useState(preferBrowser);
  const [browserLaunched, setBrowserLaunched] = useState(false);
  const [browserError, setBrowserError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const webViewRef = useRef<WebViewType | null>(null);
  const mainFrameUrl = useRef(url.trim());
  const mountedRef = useRef(true);
  const autoOpenedRef = useRef(false);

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
    setBrowserMode(preferBrowser);
    setBrowserLaunched(false);
    setBrowserError('');
    mainFrameUrl.current = url.trim();
    autoOpenedRef.current = false;
  }, [url, preferBrowser]);

  const openCustomTab = useCallback(async (closeOnReturn = false) => {
    if (!approvedInitialUrl) return;
    const targetUrl = url.trim();
    setBrowserError('');
    try {
      await WebBrowser.openBrowserAsync(targetUrl, {
        showTitle: true,
        enableDefaultShareMenuItem: true,
        toolbarColor: palette.panel,
        secondaryToolbarColor: palette.ink
      });
      if (mountedRef.current) {
        setBrowserLaunched(true);
        if (closeOnReturn) onClose();
      }
      return;
    } catch {
      // Fall back to system browser when Custom Tabs are unavailable.
    }
    const opened = await openExternalResourceUrl(targetUrl, palette);
    if (mountedRef.current) {
      if (opened) {
        setBrowserLaunched(true);
      } else {
        setBrowserError('Could not open an external browser on this device.');
      }
    }
  }, [approvedInitialUrl, onClose, palette, url]);

  useEffect(() => {
    if (!browserMode || !approvedInitialUrl || autoOpenedRef.current) return;
    autoOpenedRef.current = true;
    void openCustomTab(true);
  }, [approvedInitialUrl, browserMode, openCustomTab]);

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
    if (url.trim() === OFFICIAL_RESULT_URL && (loadFailed || !WebViewComponent)) {
      try {
        await WebBrowser.openBrowserAsync(OFFICIAL_RESULT_URL, { showTitle: true, toolbarColor: palette.panel });
        return;
      } catch {
        // Fall back to the device browser if Custom Tabs are unavailable.
      }
    }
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
  const trimmedNote = note?.trim() || '';

  const backButton = (
    <IconButton label={backLabel} palette={palette} onPress={onClose} icon={color => <BackIcon color={color} />} />
  );

  if (!approvedInitialUrl) {
    return (
      <SafeAreaView edges={['top', 'bottom']} style={[s.root, { backgroundColor: palette.panel }]}>
        <View style={[s.topBar, { borderBottomColor: palette.lineSoft }]}>
          {backButton}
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
            <Action label="Close" shape="pill" theme={theme} onPress={onClose} />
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
        <Action label="Retry" shape="pill" theme={theme} onPress={handleReload} />
        <Action label="Open in Browser" shape="pill" secondary theme={theme} onPress={() => void handleOpenInBrowser()} />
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
        <Action label="Open in Browser" shape="pill" theme={theme} onPress={() => void handleOpenInBrowser()} />
        <Action label="Close" shape="pill" secondary theme={theme} onPress={onClose} />
      </View>
      {browserError ? (
        <Text style={[s.inlineError, { color: palette.danger }]}>{browserError}</Text>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[s.root, { backgroundColor: palette.panel }]}>
      <View style={[s.topBar, { borderBottomColor: palette.lineSoft }]}>
        {backButton}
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
        <View style={s.actions}>
          {canGoBack ? (
            <IconButton
              label="Previous page"
              palette={palette}
              onPress={handleWebViewBack}
              icon={color => <BackIcon color={color} size={17} />}
            />
          ) : null}
          <IconButton
            label="Reload page"
            palette={palette}
            onPress={handleReload}
            icon={color => <RefreshIcon color={color} size={17} />}
          />
          <IconButton
            label="Open in browser"
            palette={palette}
            onPress={() => void handleOpenInBrowser()}
            icon={color => <ExternalLinkIcon color={color} size={17} />}
          />
        </View>
      </View>

      {isPayment ? (
        <View style={[s.warningBanner, { backgroundColor: palette.bannerBg, borderBottomColor: palette.bannerBorder }]}>
          <Text style={[s.warningText, { color: palette.bannerText }]}>{PAYMENT_WARNING_COPY}</Text>
        </View>
      ) : null}

      {trimmedNote ? (
        <View style={[s.noteBar, { backgroundColor: palette.cardAlt, borderBottomColor: palette.lineSoft }]}>
          <Text style={[s.noteText, { color: palette.muted }]}>{trimmedNote}</Text>
        </View>
      ) : null}

      {browserError && !loadFailed && WebViewComponent ? (
        <View style={[s.noteBar, { backgroundColor: palette.cardAlt, borderBottomColor: palette.lineSoft }]}>
          <Text style={[s.inlineError, { color: palette.danger }]}>{browserError}</Text>
        </View>
      ) : null}

      <View style={s.viewerWrap}>
        {browserMode ? (
          <View style={[s.errorState, { backgroundColor: palette.panel }]}>
            <Text style={[s.errorTitle, { color: palette.text }]}>Opening in browser</Text>
            <Text style={[s.errorCopy, { color: palette.muted }]}>
              {browserLaunched
                ? 'AKTU OneView opened in your browser so its certificate verifies safely.'
                : 'Opening AKTU’s official portal in your browser for reliable CAPTCHA and certificate support.'}
            </Text>
            <View style={s.errorActions}>
              <Action label="Open in Browser" shape="pill" theme={theme} onPress={() => void openCustomTab(false)} />
              <Action
                label="Try in-app viewer"
                shape="pill"
                secondary
                theme={theme}
                onPress={() => {
                  setBrowserMode(false);
                  setLoadFailed(false);
                  setLoading(true);
                }}
              />
            </View>
            {browserError ? (
              <Text style={[s.inlineError, { color: palette.danger }]}>{browserError}</Text>
            ) : null}
          </View>
        ) : !WebViewComponent ? (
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
              originWhitelist={['https://*']}
              allowFileAccess={false}
              allowFileAccessFromFileURLs={false}
              allowUniversalAccessFromFileURLs={false}
              javaScriptCanOpenWindowsAutomatically={false}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              sharedCookiesEnabled={true}
              thirdPartyCookiesEnabled={true}
              setSupportMultipleWindows={false}
              mixedContentMode="never"
              allowsBackForwardNavigationGestures={true}
              onLoadStart={(event) => {
                mainFrameUrl.current = event.nativeEvent.url;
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
                if (event.nativeEvent.url !== mainFrameUrl.current) return;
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
                <LoadingIndicator size="small" color={palette.accent} />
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
    paddingVertical: 8,
    borderBottomWidth: 1
  },
  grow: {
    flex: 1,
    minWidth: 0
  },
  title: {
    fontSize: 14.5,
    fontWeight: '800'
  },
  host: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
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
    lineHeight: 16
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
