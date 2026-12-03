type Listener = (userId: string) => void;
const listeners = new Set<Listener>();

/** Tells open screens (such as the discovery deck) to drop someone the member just reported or blocked. */
export function hidePerson(userId: string): void {
  for (const l of listeners) l(userId);
}

export function onPersonHidden(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
