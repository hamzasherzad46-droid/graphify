export interface PacedPart {
  work: number;
  rest: number;
}

const toFive = (minutes: number): number => Math.max(5, Math.floor(minutes / 5) * 5);

/** Each part stops well before the time it usually starts to hurt, then rests for as long as half of it. */
export const paceJob = (jobMinutes: number, hurtsAfter: number): PacedPart[] => {
  const work = Math.min(toFive(hurtsAfter * 0.8), jobMinutes);
  const rest = toFive(Math.max(5, work / 2 + 2.5));
  const parts: PacedPart[] = [];
  for (let left = jobMinutes; left > 0; left -= work) parts.push({ work: Math.min(work, left), rest });
  parts[parts.length - 1]!.rest = 0;
  return parts;
};
