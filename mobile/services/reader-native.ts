import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { LibraryError } from './types';

export type PdfCacheConfigResult = {
  preloadOffset: boolean;
  cacheSize: boolean;
  thumbnailsCacheSize: boolean;
};

type ReaderNative = {
  setFullscreen(enabled: boolean): Promise<void>;
  setKeepScreenOn?(enabled: boolean): Promise<void>;
  setPdfNightMode?(enabled: boolean): Promise<boolean>;
  configurePdfCache?(preloadOffsetDp: number, cacheSize: number, thumbnailsCacheSize: number): Promise<PdfCacheConfigResult>;
  canSharePdfWithChatGpt(): Promise<boolean>;
  sharePdfWithChatGpt(path: string): Promise<void>;
};

const native = Platform.OS === 'android' ? requireOptionalNativeModule<ReaderNative>('ReaderNative') : null;

const EMPTY_PDF_CACHE_CONFIG: PdfCacheConfigResult = {
  preloadOffset: false,
  cacheSize: false,
  thumbnailsCacheSize: false,
};

export async function configureAndroidPdfCache(
  preloadOffsetDp = 300,
  cacheSize = 200,
  thumbnailsCacheSize = 36
): Promise<PdfCacheConfigResult> {
  if (!native?.configurePdfCache) return EMPTY_PDF_CACHE_CONFIG;
  try {
    return await native.configurePdfCache(preloadOffsetDp, cacheSize, thumbnailsCacheSize);
  } catch {
    return EMPTY_PDF_CACHE_CONFIG;
  }
}

export async function setAndroidPdfNightMode(enabled: boolean): Promise<boolean> {
  if (!native?.setPdfNightMode) return false;
  try {
    return Boolean(await native.setPdfNightMode(enabled));
  } catch {
    return false;
  }
}

export async function setAndroidKeepScreenOn(enabled: boolean): Promise<void> {
  if (!native?.setKeepScreenOn) return;
  try {
    await native.setKeepScreenOn(enabled);
  } catch {}
}

export function useReaderKeepAwake(active: boolean) {
  useEffect(() => {
    const apply = () => {
      void setAndroidKeepScreenOn(active && AppState.currentState === 'active');
    };
    apply();
    const subscription = AppState.addEventListener('change', apply);
    return () => {
      subscription.remove();
      void setAndroidKeepScreenOn(false);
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
