/**
 * The student's own position, for the "you are here" dot and walking directions. It's only asked
 * for when they tap the locate button or Directions, and it never leaves the phone: routes are
 * worked out on the device.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import * as Location from 'expo-location';

export interface Spot {
  lat: number;
  lon: number;
  accuracy: number;
}
export type LocationStatus = 'off' | 'asking' | 'on' | 'denied' | 'unavailable';

export function useMyLocation() {
  const [spot, setSpot] = useState<Spot | null>(null);
  const [status, setStatus] = useState<LocationStatus>('off');
  const watch = useRef<{ remove(): void } | null>(null);
  const first = useRef<((s: Spot | null) => void)[]>([]);

  const settle = (s: Spot | null) => {
    const waiting = first.current;
    first.current = [];
    waiting.forEach((f) => f(s));
  };

  const begin = useCallback(async () => {
    if (watch.current) return;
    try {
      watch.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, distanceInterval: 3, timeInterval: 2000 },
        (p) => {
          const s = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy ?? 50 };
          setSpot(s);
          setStatus('on');
          settle(s);
        },
        () => {
          setStatus('unavailable');
          settle(null);
        },
      );
    } catch {
      setStatus('unavailable');
      settle(null);
    }
  }, []);

  /** Ask for the position (once), and resolve with the first fix, or null if there isn't one. */
  const locate = useCallback(async (): Promise<Spot | null> => {
    if (spot) return spot;
    setStatus('asking');
    const fix = new Promise<Spot | null>((resolve) => {
      first.current.push(resolve);
      setTimeout(() => resolve(null), 12000);
    });
    try {
      const p = await Location.requestForegroundPermissionsAsync();
      if (!p.granted) {
        setStatus('denied');
        settle(null);
        return null;
      }
    } catch {
      setStatus('unavailable');
      settle(null);
      return null;
    }
    begin();
    const s = await fix;
    if (!s) setStatus((st) => (st === 'asking' ? 'unavailable' : st));
    return s;
  }, [spot, begin]);

  // Already allowed before: show the dot straight away, without asking again.
  useEffect(() => {
    let live = true;
    Location.getForegroundPermissionsAsync()
      .then((p) => {
        if (live && p.granted) begin();
      })
      .catch(() => {});
    return () => {
      live = false;
      watch.current?.remove();
      watch.current = null;
    };
  }, [begin]);

  return { spot, status, locate };
}
