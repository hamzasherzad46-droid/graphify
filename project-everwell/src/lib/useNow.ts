import { useIsFocused } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** The time now, kept right while the screen is showing. Changes exactly on the second or the minute. */
export const useNow = (every: 'second' | 'minute'): Date => {
  const focused = useIsFocused();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!focused) return;
    const step = every === 'second' ? 1000 : 60_000;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      clearTimeout(timer);
      setNow(new Date());
      timer = setTimeout(tick, step - (Date.now() % step) + 5);
    };
    tick();
    const watching = AppState.addEventListener('change', (to) => (to === 'active' ? tick() : clearTimeout(timer)));
    return () => {
      clearTimeout(timer);
      watching.remove();
    };
  }, [focused, every]);
  return now;
};
