import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { LibraryError } from './types';

type ReaderNative = {
  setFullscreen(enabled: boolean): Promise<void>;
  setKeepScreenOn?(enabled: boolean): Promise<void>;
  configurePdfCache?(preloadOffsetDp: number, cacheSize: number, thumbnailsCacheSize: number): Promise<boolean>;
  setPdfNightMode?(enabled: boolean): Promise<boolean>;
  canSharePdfWithChatGpt(): Promise<boolean>;
  sharePdfWithChatGpt(path: string): Promise<void>;
};

const native = Platform.OS === 'android' ? requireOptionalNativeModule<ReaderNative>('ReaderNative') : null;

let pdfCacheConfigured = false;

export function configureAndroidPdfCache(preloadOffsetDp = 300, cacheSize = 200, thumbnailsCacheSize = 36): void {
  if (Platform.OS !== 'android' || pdfCacheConfigured || !native?.configurePdfCache) return;
  pdfCacheConfigured = true;
  void native.configurePdfCache(preloadOffsetDp, cacheSize, thumbnailsCacheSize).catch(() => {
    pdfCacheConfigured = false;
  });
}

export function setAndroidPdfNightMode(enabled: boolean): Promise<boolean> {
  if (Platform.OS !== 'android' || !native?.setPdfNightMode) return Promise.resolve(false);
  return native.setPdfNightMode(enabled).catch(() => false);
}

export function useReaderKeepAwake(active: boolean) {
  useEffect(() => {
    if (Platform.OS !== 'android' || !native?.setKeepScreenOn) return;
    const apply = () => {
      void native.setKeepScreenOn?.(active && AppState.currentState === 'active').catch(() => {});
    };
    apply();
    const subscription = AppState.addEventListener('change', apply);
    return () => {
      subscription.remove();
      void native.setKeepScreenOn?.(false).catch(() => {});
    };
  }, [active]);
}

export function useReaderFullscreen(fullscreen: boolean) {
  useEffect(() => {
    const apply = () => { void native?.setFullscreen(fullscreen && AppState.currentState === 'active').catch(() => {}); };
    apply();
    const subscription = AppState.addEventListener('change', apply);
    return () => {
      subscription.remove();
      void native?.setFullscreen(false).catch(() => {});
    };
  }, [fullscreen]);
}

export function useChatGptSharing() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let active = true;
    const check = () => {
      void native?.canSharePdfWithChatGpt().then(value => { if (active) setAvailable(value); }).catch(() => { if (active) setAvailable(false); });
    };
    check();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') check(); });
    return () => { active = false; subscription.remove(); };
  }, []);
  return available;
}

export async function sharePdfWithChatGpt(path: string) {
  if (!native || !await native.canSharePdfWithChatGpt()) throw new LibraryError('ChatGPT cannot receive PDFs on this device. Use Share PDF to choose another app.');
  await native.sharePdfWithChatGpt(path);
}
