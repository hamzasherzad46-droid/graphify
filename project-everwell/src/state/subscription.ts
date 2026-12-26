import { useSyncExternalStore } from 'react';

export interface Subscription {
  active: boolean;
  /** Set once cancelled: they can keep using it until this date. */
  ending: boolean;
  /** When the next payment is taken, or when it ends. Only Apple tells the app this. */
  renews: string | null;
}

let subscription: Subscription = { active: false, ending: false, renews: null };
const listeners = new Set<() => void>();

export const subscribed = (): boolean => subscription.active;

export const setSubscription = (next: Subscription): void => {
  subscription = next;
  for (const listener of listeners) listener();
};

export const useSubscription = (): Subscription =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => subscription,
    () => subscription,
  );
