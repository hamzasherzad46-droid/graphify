/**
 * The small "added" sound. A soft, short pop made from two sine waves:
 * synthesised in the browser on web, and the same pop as a tiny WAV on phones.
 * It's a quiet confirmation, not a celebration.
 */
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

let ctx: AudioContext | null = null;
let player: { seekTo: (s: number) => unknown; play: () => void } | null = null;

function webPop() {
  const AC = (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext;
  if (!AC) return;
  ctx = ctx ?? new AC();
  const c = ctx!;
  if (c.state === 'suspended') c.resume();
  const t = c.currentTime + 0.005;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.16, t + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
  gain.connect(c.destination);
  for (const [mult, level] of [[1, 1], [2, 0.22]] as const) {
    const osc = c.createOscillator();
    const g = c.createGain();
    g.gain.value = level;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(600 * mult, t);
    osc.frequency.linearRampToValueAtTime(900 * mult, t + 0.06);
    osc.connect(g).connect(gain);
    osc.start(t);
    osc.stop(t + 0.2);
  }
}

export function playAddSound() {
  try {
    if (Platform.OS === 'web') return webPop();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (!player) {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { createAudioPlayer } = require('expo-audio');
      player = createAudioPlayer(require('../../assets/sounds/add.wav'));
      player!.play();
      return;
    }
    player.seekTo(0);
    player.play();
  } catch {
    // Sound is a nicety; never let it break saving.
  }
}
