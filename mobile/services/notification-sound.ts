import * as Haptics from 'expo-haptics';
import type { AudioPlayer } from 'expo-audio';

let chimePlayer: AudioPlayer | null = null;
let audioModeConfigured = false;

/**
 * Plays a lightweight notification bell chime for incoming developer updates,
 * respecting device silent mode and falling back safely to a soft haptic pulse.
 */
export async function playNotificationSound(): Promise<void> {
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

  try {
    const expoAudio = require('expo-audio') as typeof import('expo-audio');
    if (!audioModeConfigured && typeof expoAudio.setAudioModeAsync === 'function') {
      audioModeConfigured = true;
      await expoAudio
        .setAudioModeAsync({
          playsInSilentMode: false,
          interruptionMode: 'mixWithOthers'
        })
        .catch(() => {});
    }

    if (!chimePlayer && typeof expoAudio.createAudioPlayer === 'function') {
      const source = require('../assets/notify.wav') as number;
      chimePlayer = expoAudio.createAudioPlayer(source);
    }

    if (chimePlayer) {
      await chimePlayer.seekTo(0).catch(() => {});
      chimePlayer.play();
    }
  } catch {
    // Gracefully ignore when audio module is unavailable (e.g. headless test environments).
  }
}
