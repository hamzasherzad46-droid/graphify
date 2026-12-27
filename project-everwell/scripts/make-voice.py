"""Records Everwell's own voice: every line in lines.json, read by Kokoro's "Lewis".

  python scripts/make-voice.py lines.json model-folder [--again]

The model folder needs model.onnx, tokenizer.json and bm_lewis.bin from
https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX (Apache 2.0, trained on permissively licensed audio).
Needs Python 3.12 with onnxruntime, numpy, misaki[en] and en_core_web_sm, and ffmpeg with MP3.
It writes assets/voice/*.mp3 and lines.json, and src/voice/pack.ts. Nothing is sent anywhere.
Lines that are already recorded are kept, unless you add --again. To redo one, take it out of lines.json first.
"""
import json
import os
import re
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

RATE = 24000
SPEED = 0.85  # Unhurried. 1 is Lewis's usual pace.
MOST = 1_300_000  # Bytes in one file, so a screen never waits long for its words.
OUT = Path('assets/voice')

ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
TENS = 'x x twenty thirty forty fifty sixty seventy eighty ninety'.split()
# Said more like part of a sentence, because they came out unclear by themselves.
RETAKE = {'Knees.': 40, 'Living room.': 40}
MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December'
FIRST = {1: 'first', 2: 'second', 3: 'third', 5: 'fifth', 8: 'eighth', 9: 'ninth', 12: 'twelfth', 20: 'twentieth', 30: 'thirtieth'}


def words(n):
    return ONES[n] if n < 20 else TENS[n // 10] + (f'-{ONES[n % 10]}' if n % 10 else '')


def nth(n):
    if n in FIRST:
        return FIRST[n]
    return f'{words(n)}th' if n < 20 else f'{TENS[n // 10]}-{FIRST.get(n % 10, ONES[n % 10] + "th")}'


def clock(match):
    hour, minute, half = int(match[1]), int(match[2]), match[3]
    past = '' if minute == 0 else f' oh {words(minute)}' if minute < 10 else f' {words(minute)}'
    if not half:
        return words(hour) + (past or ' o’clock')
    if minute == 0 and hour == 12:
        return 'twelve noon' if half == 'pm' else 'midnight'
    late = hour % 12 + (12 if half == 'pm' else 0)
    part = 'in the morning' if 5 <= late < 12 else 'in the afternoon' if 12 <= late < 17 else 'in the evening' if 17 <= late < 21 else 'at night'
    return f'{words(hour)}{past or " o’clock"}, {part}'


def digits(text):
    said = ' '.join('oh' if d == '0' else ONES[int(d)] for d in text)
    return re.sub(r'\b(\w+) \1\b', r'double \1', said) if len(text) > 3 else said


def pounds(match):
    whole, pence, big = match[1].replace(',', ''), match[2], match[3]
    if big:
        point = f' point {digits(pence)}' if pence else ''
        return f'{words(int(whole))}{point} {big} pounds'
    return f'{whole} pounds' + (f' {words(int(pence))}' if pence else '')


def spoken(line):
    """The same words, written the way someone would say them."""
    say = line
    for pattern, to in [
        (r'(\d{1,2}):(\d\d)(?: ([ap]m))?', clock),
        (r'£([\d,]+)(?:\.(\d+))?(?: (million|billion))?', pounds),
        (r'\b(\d{1,2})p\b', lambda m: f'{words(int(m[1]))} pence'),
        (rf'\b(\d{{1,2}}) ({MONTHS})\b', lambda m: f'{"The" if m.start() == 0 else "the"} {nth(int(m[1]))} of {m[2]}'),
        (r'\b0\d{2,4}(?: \d{3,4}){1,2}\b', lambda m: ', '.join(digits(part) for part in m[0].split())),
        (r'\b(999|159|111|101|1471|7726)\b(?! reports)', lambda m: digits(m[0])),
        (r'\b0(?=\.$| of )', 'none'),
        (r'A&E', 'A and E'),
        (r' ?& ?', ' and '),
        (r'\bPIN(s?)\b', r'pin\1'),
        (r'\bSUB\b', 'sub'),
        (r'\bOK\b', 'okay'),
        (r'\bITVX\b', 'I T V X'),
        (r'\bvs\b', 'versus'),
        (r'[“”"]', ''),
        (r'\s+', ' '),
    ]:
        say = re.sub(pattern, to, say)
    return say.strip()


voice = model = speak_as = None


def ready(folder):
    global voice, model, speak_as, vocab
    import warnings

    warnings.filterwarnings('ignore')
    import numpy as np
    import onnxruntime as ort
    from misaki import en, espeak

    options = ort.SessionOptions()
    options.intra_op_num_threads = options.inter_op_num_threads = 1
    model = ort.InferenceSession(f'{folder}/model.onnx', options, providers=['CPUExecutionProvider'])
    vocab = json.loads(Path(folder, 'tokenizer.json').read_text())['model']['vocab']
    voice = np.fromfile(f'{folder}/bm_lewis.bin', np.float32).reshape(-1, 1, 256)
    speak_as = en.G2P(trf=False, british=True, fallback=espeak.EspeakFallback(british=True))


def record(line):
    """One line as MP3, evened out so none is louder than the rest."""
    import numpy as np

    sounds = speak_as(spoken(line))[0]
    ids = [vocab[sound] for sound in sounds if sound in vocab]
    names = [part.name for part in model.get_inputs()]
    sound = model.run(None, {names[0]: np.array([[0, *ids, 0]], np.int64), 'style': voice[RETAKE.get(line, len(ids))], 'speed': np.array([SPEED], np.float32)})[0].reshape(-1)

    loud = np.flatnonzero(np.abs(sound) > 0.012)
    sound = sound[max(0, loud[0] - RATE // 25) : loud[-1] + RATE // 8]
    voiced = np.abs(sound) > 0.02
    sound = sound * min(0.1 / np.sqrt(np.mean(sound[voiced] ** 2)), 0.89 / np.abs(sound).max())
    fade = np.linspace(0, 1, RATE // 100)
    sound[: len(fade)] *= fade
    sound[-len(fade) :] *= fade[::-1]
    # A touch more warmth and a little less edge.
    shape = 'highpass=f=55,bass=g=2:f=160,treble=g=-1.5:f=7000,alimiter=limit=0.95'
    made = subprocess.run(
        ['ffmpeg', '-loglevel', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-af', shape]
        + ['-c:a', 'libmp3lame', '-b:a', '40k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', '-'],
        input=sound.astype('<f4').tobytes(), capture_output=True, check=True,
    )
    return made.stdout


def already(lines):
    """What's been recorded before. Those files are left alone, and new lines go on the end."""
    if '--again' in sys.argv or not (OUT / 'lines.json').exists():
        return [bytearray()], {}
    files = [bytearray(path.read_bytes()) for path in sorted(OUT.glob('voice-*.mp3'))]
    index = json.loads((OUT / 'lines.json').read_text())
    return files or [bytearray()], {line: clip for line, clip in index.items() if line in lines}


def main():
    groups = json.loads(Path(sys.argv[1]).read_text())
    lines = {line: None for group in groups.values() for line in group}
    folder = os.path.abspath(sys.argv[2])
    OUT.mkdir(parents=True, exist_ok=True)
    files, index = already(lines)
    new = [line for line in lines if line not in index]
    first = {group[0] for group in groups.values() if group}
    with ProcessPoolExecutor(os.cpu_count(), initializer=ready, initargs=(folder,)) as pool:
        for at, (line, made) in enumerate(zip(new, pool.map(record, new, chunksize=8))):
            if files[-1] and (len(files[-1]) + len(made) > MOST or (line in first and len(files[-1]) > MOST / 2)):
                files.append(bytearray())
            index[line] = [len(files) - 1, len(files[-1]), len(made)]
            files[-1] += made
            if at % 250 == 0:
                print(at, 'of', len(new), flush=True)
    for old in OUT.glob('*.mp3'):
        old.unlink()
    for at, data in enumerate(files):
        (OUT / f'voice-{at:02}.mp3').write_bytes(data)
    (OUT / 'lines.json').write_text(json.dumps(index, ensure_ascii=False, separators=(',', ':')) + '\n')
    needs = '\n'.join(f"  require('../../assets/voice/voice-{at:02}.mp3')," for at in range(len(files)))
    Path('src/voice/pack.ts').write_text(
        "import type { Clips } from './lines';\n\n"
        '/** Made by scripts/make-voice.py. Each file is many short recordings, one after another. */\n'
        f'export const FILES: readonly number[] = [\n{needs}\n];\n\n'
        '/** Where each line sits in them. */\n'
        "export const clips: Clips = require('../../assets/voice/lines.json');\n"
    )
    print(f'{len(index)} lines, {len(new)} of them new, {sum(map(len, files)) / 1e6:.1f} MB in {len(files)} files')


if __name__ == '__main__':
    main()
