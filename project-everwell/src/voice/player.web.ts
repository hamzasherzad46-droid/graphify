import type { Clip } from './lines';
import { FILES } from './pack';

let context: AudioContext | null = null;
const loaded = new Map<number, Promise<ArrayBuffer>>();
let playing: AudioBufferSourceNode | null = null;
let turn = 0;

/** Browsers only allow sound that starts from a press, so this is called before anything is waited for. */
export const wake = (): void => {
  context ??= new AudioContext();
  void context.resume();
};

const fetchFile = async (file: number): Promise<ArrayBuffer> => {
  const from = FILES[file] as unknown as string | { uri: string };
  const answer = await fetch(typeof from === 'string' ? from : from.uri);
  if (!answer.ok) throw new Error('No recording');
  return answer.arrayBuffer();
};

/** Each file is fetched once. One that fails is tried again the next time it's wanted. */
export const load = (file: number): Promise<ArrayBuffer> => {
  const before = loaded.get(file);
  if (before) return before;
  const now = fetchFile(file);
  loaded.set(file, now);
  now.catch(() => loaded.delete(file));
  return now;
};

/** True once it has been heard to the end. Throws when it can't be played, so the phone's voice can take over. */
export const playClip = async ([file, start, length]: Clip): Promise<boolean> => {
  const mine = ++turn;
  wake();
  const sound = await context!.decodeAudioData((await load(file)).slice(start, start + length));
  if (mine !== turn) return false;
  return new Promise((resolve) => {
    playing = context!.createBufferSource();
    playing.buffer = sound;
    playing.connect(context!.destination);
    playing.onended = () => resolve(mine === turn);
    playing.start();
  });
};

export const stopClip = (): void => {
  turn++;
  playing?.stop();
  playing = null;
};
