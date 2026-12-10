import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import { prefs } from '../lib/prefs';

/** How UNDO looks: dark (the default), light, or whatever the phone is set to. */
export type AppearancePref = 'dark' | 'light' | 'system';
export const APPEARANCE_OPTIONS: Array<{ value: AppearancePref; label: string }> = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'Match phone' },
];
const KEY = 'appearance';
const STORAGE_KEY = `undo.pref.${KEY}`; // the key prefs uses; read directly on web to avoid a flash

function valid(v: string | null | undefined): v is AppearancePref {
  return v === 'dark' || v === 'light' || v === 'system';
}

/** On web the saved choice can be read before the first paint. Phones read it from the secure store. */
function savedOnWeb(): AppearancePref | null {
  if (Platform.OS !== 'web') return null;
  try {
    const v = globalThis.localStorage?.getItem(STORAGE_KEY);
    return valid(v) ? v : null;
  } catch {
    return null;
  }
}

interface AppearanceState {
  pref: AppearancePref;
  scheme: 'light' | 'dark';
  setPref: (pref: AppearancePref) => void;
}
const AppearanceContext = createContext<AppearanceState>({ pref: 'dark', scheme: 'dark', setPref: () => undefined });

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<AppearancePref>(() => savedOnWeb() ?? 'dark');
  const system = useColorScheme();

  useEffect(() => {
    if (Platform.OS === 'web') return;
    void prefs
      .get(KEY)
      .then((v) => {
        if (valid(v)) setPrefState(v);
      })
      .catch(() => undefined);
  }, []);

  // Phones: native parts (keyboard, alerts, pickers) follow the same choice.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    Appearance.setColorScheme(pref === 'system' ? 'unspecified' : pref);
  }, [pref]);

  // "Match phone" with no answer from the phone stays dark.
  const scheme: 'light' | 'dark' = pref === 'system' ? (system === 'light' ? 'light' : 'dark') : pref;

  // Web: the page behind the app, scrollbars and form controls match too.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.style.colorScheme = scheme;
    document.body.style.backgroundColor = scheme === 'dark' ? '#121216' : '#F6F3EE';
  }, [scheme]);

  const setPref = useCallback((next: AppearancePref) => {
    setPrefState(next);
    void prefs.set(KEY, next).catch(() => undefined);
  }, []);

  const value = useMemo(() => ({ pref, scheme, setPref }), [pref, scheme, setPref]);
  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

export function useAppearance(): AppearanceState {
  return useContext(AppearanceContext);
}
