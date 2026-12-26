import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';

const TAG = 'session';

/** Stops the phone going dark part-way through a movement. Not every device allows it. */
export const useScreenOn = (): void => {
  useEffect(() => {
    let on = false;
    activateKeepAwakeAsync(TAG).then(
      () => {
        on = true;
      },
      () => {},
    );
    return () => {
      if (on) void deactivateKeepAwake(TAG).catch(() => {});
    };
  }, []);
};
