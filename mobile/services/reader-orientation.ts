import { Platform } from 'react-native';

let pending: Promise<void> = Promise.resolve();

export function setReaderRotation(enabled: boolean) {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
  pending = pending.then(async () => {
    const orientation = await import('expo-screen-orientation');
    if (enabled) {
      await orientation.unlockAsync();
    } else {
      await orientation.lockAsync(orientation.OrientationLock.PORTRAIT_UP);
    }
  }).catch(() => {
    // An older development client may not include the native module.
  });
}
