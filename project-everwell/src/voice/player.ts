import { Asset } from 'expo-asset';
import { type AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import type { Clip } from './lines';
import { FILES } from './pack';

let playing: AudioPlayer | null = null;
let turn = 0;

/** Already on the phone, so there's nothing to fetch. */
export const load = async (_file: number): Promise<void> => {};
let finish: ((heard: boolean) => void) | null = null;

/** Heard even when an iPhone is on silent, because someone has just asked to listen. */
export const wake = (): void => {
  void setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers' }).catch(() => {});
};

/** Copies one line out of the recording, the first time it's needed. */
const lineFile = async ([file, start, length]: Clip): Promise<string> => {
  const [asset] = await Asset.loadAsync(FILES[file]!);
  const line = new File(Paths.cache, `everwell-${asset!.hash}-${start}.mp3`);
  if (!line.exists || line.size !== length) {
    const all = new File(asset!.localUri!).open();
    try {
      all.offset = start;
      line.create({ overwrite: true });
      line.write(await all.readBytes(length));
    } finally {
      all.close();
    }
  }
  return line.uri;
};

/** True once it has been heard to the end. Throws when it can't be played, so the phone's voice can take over. */
export const playClip = async (clip: Clip): Promise<boolean> => {
  const mine = ++turn;
  const uri = await lineFile(clip);
  if (mine !== turn) return false;
  return new Promise((resolve) => {
    const player = createAudioPlayer({ uri });
    playing = player;
    finish = (heard) => {
      finish = null;
      playing = null;
      player.remove();
      resolve(heard);
    };
    player.addListener('playbackStatusUpdate', (status) => {
      if (status.didJustFinish && playing === player) finish?.(true);
    });
    player.play();
  });
};

export const stopClip = (): void => {
  turn++;
  finish?.(false);
};
