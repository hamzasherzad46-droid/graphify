// The discovery screen shows its own "It's mutual" moment for a match made by your own like.
// The realtime match notification checks here so the same match is not announced twice.
const shown = new Set<string>();

export function markMatchShown(matchId: string): void {
  shown.add(matchId);
  if (shown.size > 200) shown.delete(shown.values().next().value as string);
}

export function wasMatchShown(matchId: string): boolean {
  return shown.has(matchId);
}
