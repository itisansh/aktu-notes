import React, { Component, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, TurboModuleRegistry, View } from 'react-native';
import type { ReactNode } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import type WebViewType from 'react-native-webview';
import type {
  ShouldStartLoadRequest,
  WebViewMessageEvent,
  WebViewNavigation
} from 'react-native-webview/lib/WebViewTypes';
import Action from '../Action';
import { Text } from '../Typography';
import { OFFICIAL_ERP_URL, OFFICIAL_ONEVIEW_URL } from '../../services/result-api-helpers';
import { ROLL_NO_REGEX } from '../../services/result-calc';
import { validateDob } from '../../services/result-dob';
import {
  buildAktuPrefillScript,
  formatPortalHostLabel,
  isOfficialAktuPortalUrl,
  isSafeWebViewNavigationUrl,
  parsePortalBridgeMessage
} from '../../services/result-portal';
import { getTheme } from '../../services/theme';
import type { ThemeMode } from '../../services/theme';

let cachedWebView: typeof WebViewType | null | undefined;

/**
 * Checks whether the native RNCWebViewModule binary dependency is linked in this build
 * before requiring react-native-webview (which otherwise throws at import time).
 */
export function isInAppWebViewAvailable(): boolean {
  return getNativeWebViewComponent() !== null;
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

class PortalErrorBoundary extends Component<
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
 * Crash-safe in-app AKTU OneView/ERP portal modal.
 * Pre-fills only the user's saved Roll No. and DOB on official AKTU pages while
 * leaving CAPTCHA solving strictly to the user in the visible portal UI.
 */
export default function PortalWebViewModal({
  visible,
  theme,
  initialUrl,
  rollNo,
  dob,
  onClose,
  onOpenExternal
}: {
  visible: boolean;
  theme: ThemeMode;
  initialUrl: string;
  rollNo: string;
  dob: string;
  onClose: () => void;
  onOpenExternal: (url: string) => void;
}) {
  const palette = getTheme(theme);
  const [activeUrl, setActiveUrl] = useState(initialUrl);
  const [currentUrl, setCurrentUrl] = useState(initialUrl);
  const [canGoBack, setCanGoBack] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [prefillNotice, setPrefillNotice] = useState('');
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
    if (!visible) return;
    const safeStart = isSafeWebViewNavigationUrl(initialUrl) ? initialUrl : OFFICIAL_ONEVIEW_URL;
    setActiveUrl(safeStart);
    setCurrentUrl(safeStart);
    setCanGoBack(false);
    setLoading(true);
    setLoadError('');
    setPrefillNotice('');
    setReloadKey((n) => n + 1);
  }, [initialUrl, visible]);

  function handleCloseOrBack() {
    if (canGoBack && webViewRef.current) {
      webViewRef.current.goBack();
      return;
    }
    onClose();
  }

  const hasSavedRoll = ROLL_NO_REGEX.test(rollNo.trim());
  const hasSavedDob = validateDob(dob).valid;
  const hasAnySavedDetails = hasSavedRoll || hasSavedDob;
  const onOfficialForm = isOfficialAktuPortalUrl(currentUrl);
  const isErpActive = formatPortalHostLabel(currentUrl) === 'erp.aktu.ac.in' || activeUrl === OFFICIAL_ERP_URL;
  const WebViewComponent = getNativeWebViewComponent();

  function resetLoadState(nextUrl?: string) {
    if (nextUrl) {
      setActiveUrl(nextUrl);
      setCurrentUrl(nextUrl);
      setCanGoBack(false);
    }
    setLoadError('');
    setPrefillNotice('');
    setLoading(true);
    setReloadKey((n) => n + 1);
  }

  function runPrefill(force: boolean) {
    if (!webViewRef.current || !onOfficialForm || !hasAnySavedDetails) return;
    try {
      webViewRef.current.injectJavaScript(buildAktuPrefillScript(rollNo, dob, { force }));
    } catch {
      // Non-fatal: user can still type directly into the page.
    }
  }

  function handleRetry() {
    resetLoadState();
  }

  function handleSwitchPortal() {
    const nextUrl = isErpActive ? OFFICIAL_ONEVIEW_URL : OFFICIAL_ERP_URL;
    resetLoadState(nextUrl);
  }

  function handleNavigationChange(nav: WebViewNavigation) {
    if (!mountedRef.current) return;
    setCanGoBack(Boolean(nav.canGoBack));
    if (nav.url && isSafeWebViewNavigationUrl(nav.url)) {
      setCurrentUrl(nav.url);
    }
  }

  function handleShouldStartLoad(request: ShouldStartLoadRequest): boolean {
    return isSafeWebViewNavigationUrl(request.url);
  }

  function handleMessage(event: WebViewMessageEvent) {
    if (!mountedRef.current) return;
    const msg = parsePortalBridgeMessage(event.nativeEvent.data);
    if (!msg) return;
    if (msg.rollFilled && msg.dobFilled) {
      setPrefillNotice('Roll No. & DOB filled — solve captcha below');
    } else if (msg.rollFilled) {
      setPrefillNotice('Roll No. filled — enter DOB & captcha below');
    } else if (msg.dobFilled) {
      setPrefillNotice('DOB filled — complete captcha below');
    }
  }

  const recoveryView = (
    <View style={[s.fallback, { backgroundColor: palette.panel }]}>
      <Text style={[s.fallbackTitle, { color: palette.text }]}>AKTU Portal Couldn&apos;t Load Here</Text>
      <Text style={[s.fallbackCopy, { color: palette.muted }]}>
        {loadError || 'AKTU servers may be busy right now. Try switching portal or opening in your browser.'}
      </Text>
      <View style={s.fallbackActions}>
        <Action label="Retry" theme={theme} onPress={handleRetry} />
        <Action
          label={isErpActive ? 'Try OneView' : 'Try ERP Portal'}
          secondary
          theme={theme}
          onPress={handleSwitchPortal}
        />
        <Action label="Open in Browser" secondary theme={theme} onPress={() => onOpenExternal(currentUrl)} />
      </View>
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleCloseOrBack}>
      <SafeAreaView style={[s.root, { backgroundColor: palette.panel }]}>
        <View style={[s.topBar, { borderBottomColor: palette.lineSoft }]}>
          <Action label="← Close" secondary theme={theme} onPress={onClose} />
          <View style={s.grow}>
            <Text numberOfLines={1} style={[s.title, { color: palette.text }]}>
              AKTU Result Portal
            </Text>
            <Text numberOfLines={1} style={[s.subTitle, { color: palette.muted }]}>
              {formatPortalHostLabel(currentUrl)}
            </Text>
          </View>
          <Action
            label={isErpActive ? 'OneView' : 'Try ERP'}
            secondary
            theme={theme}
            onPress={handleSwitchPortal}
          />
        </View>

        {hasAnySavedDetails ? (
          <View style={[s.helperBar, { backgroundColor: palette.cardAlt, borderBottomColor: palette.lineSoft }]}>
            <Text numberOfLines={2} style={[s.helperText, { color: palette.text }]}>
              {prefillNotice ||
                (onOfficialForm
                  ? 'Saved details ready — solve captcha on AKTU page.'
                  : 'Complete verification on the portal page.')}
            </Text>
            {onOfficialForm ? (
              <Action label="Fill Saved" secondary theme={theme} onPress={() => runPrefill(true)} />
            ) : null}
          </View>
        ) : null}

        <View style={s.viewerWrap}>
          {!WebViewComponent || loadError ? (
            recoveryView
          ) : (
            <PortalErrorBoundary key={`${activeUrl}:${reloadKey}`} fallback={recoveryView}>
              <WebViewComponent
                ref={webViewRef}
                key={`${activeUrl}:${reloadKey}`}
                source={{ uri: activeUrl }}
                style={s.webView}
                javaScriptEnabled
                domStorageEnabled
                sharedCookiesEnabled
                thirdPartyCookiesEnabled
                setSupportMultipleWindows={false}
                mixedContentMode="never"
                allowsBackForwardNavigationGestures
                onLoadStart={() => {
                  if (mountedRef.current) {
                    setLoading(true);
                    setPrefillNotice('');
                  }
                }}
                onLoadEnd={(event) => {
                  if (!mountedRef.current) return;
                  setLoading(false);
                  const loadedUrl = event.nativeEvent.url || currentUrl;
                  if (loadedUrl && isSafeWebViewNavigationUrl(loadedUrl)) {
                    setCurrentUrl(loadedUrl);
                  }
                  if (isOfficialAktuPortalUrl(loadedUrl) && hasAnySavedDetails) {
                    webViewRef.current?.injectJavaScript(buildAktuPrefillScript(rollNo, dob));
                  }
                }}
                onNavigationStateChange={handleNavigationChange}
                onShouldStartLoadWithRequest={handleShouldStartLoad}
                onMessage={handleMessage}
                onError={(event) => {
                  if (!mountedRef.current) return;
                  setLoading(false);
                  setLoadError(event.nativeEvent.description || 'Could not reach the AKTU portal.');
                }}
                onHttpError={(event) => {
                  if (!mountedRef.current) return;
                  if (event.nativeEvent.statusCode >= 500) {
                    setLoading(false);
                    setLoadError(`AKTU server returned ${event.nativeEvent.statusCode}. Try ERP or browser.`);
                  }
                }}
                onRenderProcessGone={() => {
                  if (!mountedRef.current) return;
                  setLoading(false);
                  setLoadError('Portal view stopped unexpectedly. Tap Retry or Open in Browser.');
                }}
                onContentProcessDidTerminate={() => {
                  if (!mountedRef.current) return;
                  setLoading(false);
                  setLoadError('Portal page reloaded unexpectedly. Tap Retry.');
                }}
              />
              {loading ? (
                <View pointerEvents="none" style={[s.loadingPill, { backgroundColor: palette.card, borderColor: palette.lineSoft }]}>
                  <ActivityIndicator size="small" color={palette.accent} />
                  <Text style={[s.loadingText, { color: palette.muted }]}>Loading AKTU portal…</Text>
                </View>
              ) : null}
            </PortalErrorBoundary>
          )}
        </View>

        <View style={[s.bottomBar, { backgroundColor: palette.card, borderTopColor: palette.lineSoft }]}>
          <View style={s.bottomBtn}>
            <Action
              label="← Page"
              secondary
              theme={theme}
              disabled={!canGoBack}
              onPress={() => webViewRef.current?.goBack()}
            />
          </View>
          <View style={s.bottomBtn}>
            <Action
              label="Reload"
              secondary
              theme={theme}
              onPress={() => {
                if (loadError || !WebViewComponent) {
                  resetLoadState();
                } else {
                  setLoadError('');
                  setPrefillNotice('');
                  setLoading(true);
                  webViewRef.current?.reload();
                }
              }}
            />
          </View>
          <View style={s.bottomBtn}>
            <Action
              label="Browser"
              secondary
              theme={theme}
              onPress={() => onOpenExternal(currentUrl)}
            />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1
  },
  grow: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: '800' },
  subTitle: { fontSize: 12, fontWeight: '600', marginTop: 1 },
  helperBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1
  },
  helperText: { flex: 1, fontSize: 12, fontWeight: '700', lineHeight: 17 },
  viewerWrap: { flex: 1, position: 'relative' },
  webView: { flex: 1 },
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
  loadingText: { fontSize: 12.5, fontWeight: '700' },
  fallback: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 12
  },
  fallbackTitle: { fontSize: 17, fontWeight: '800', textAlign: 'center' },
  fallbackCopy: { fontSize: 13.5, lineHeight: 20, textAlign: 'center' },
  fallbackActions: { width: '100%', gap: 10, marginTop: 6 },
  bottomBar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1
  },
  bottomBtn: { flex: 1 }
});
