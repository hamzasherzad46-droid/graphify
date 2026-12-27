/** One sentence each. "£7.99" and "6.30" stay in one piece, because nothing follows the dot but more of the number. */
export const sentences = (text: string): string[] =>
  text
    .replace(/\u00A0/g, ' ')
    .replace(/([.!?…]["”’)]*)\s+/g, '$1\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /[\p{L}\p{N}]/u.test(line));

/** Phones stop part-way through very long text, so it goes over a sentence or two at a time. */
export const inPieces = (lines: string[], most = 220): string[] => {
  const pieces: string[] = [];
  for (const line of lines) {
    const last = pieces[pieces.length - 1];
    if (last && last.length + line.length < most) pieces[pieces.length - 1] = `${last} ${line}`;
    else pieces.push(line);
  }
  return pieces;
};

/** Where a line sits in the recordings: which file, the byte it starts at, and how many there are. */
export type Clip = readonly [file: number, start: number, length: number];
export type Clips = Record<string, Clip>;

/** Everwell's own voice wherever there's a recording. The phone reads what people have written themselves. */
export type Turn = { line: string; clip?: Clip; /** Follows straight on from the one before. */ near?: boolean };

const DATE = /^(\w+day) (\d{1,2} \w+)(?: (\d{4}))?$/;

/** Lines that change from day to day, cut where someone would pause, so each part can be recorded once. */
const cut = (line: string): string[] =>
  line
    .replace(/[.:]$/, '')
    .replace(/^(It’s \d{1,2}:\d\d) (in the \w+|at night)$/, '$1, $2')
    .replace(/^(We’ll remind you) (?:on )?(.+) at (\d{1,2}:\d\d [ap]m)$/, '$1, $2, $3')
    .replace(/^(You added this) on (.+)$/, '$1, $2')
    .replace(/^(Card \d+) is (.+)$/, '$1, $2')
    .replace(/^(Yes, )?it’s (\w+)$/i, '$1$2')
    .split(/, and |, |: /)
    .flatMap((part) => DATE.exec(part)?.slice(1).filter(Boolean) ?? [part])
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}${/[.!?]$/.test(part) ? '' : '.'}`);

export const turns = (text: string, clips: Clips): Turn[] => {
  const clipOf = (line: string): Clip | undefined => (Object.hasOwn(clips, line) ? clips[line] : undefined);
  const all: Turn[] = [];
  let loose: string[] = [];
  const flush = () => {
    all.push(...inPieces(loose).map((line) => ({ line })));
    loose = [];
  };
  for (const line of sentences(text)) {
    const clip = clipOf(line);
    const parts = clip ? [] : cut(line);
    if (clip) {
      flush();
      all.push({ line, clip });
    } else if (parts.some(clipOf)) {
      flush();
      all.push(...parts.map((part, at) => ({ line: part, clip: clipOf(part), near: at > 0 })));
    } else loose.push(line);
  }
  flush();
  return all;
};
