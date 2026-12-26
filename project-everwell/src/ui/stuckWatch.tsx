import { type ReactNode, useEffect, useRef } from 'react';
import { type GestureResponderEvent, Platform, StyleSheet, View } from 'react-native';
import { isOn } from '../config';
import { callContact, contactLabel } from '../lib/call';
import { go, nav } from '../nav/nav';
import { getLive, onHit, showDialog } from '../state/live';
import { getState } from '../state/store';
import { seemsStuck, startWatch, tapped } from '../rules/stuck';
import { speak } from '../voice/speak';
import { startAsking } from '../state/ask';

const offerHelp = () => {
  const { words } = getLive();
  const { contact } = getState();
  showDialog({
    title: 'Would you like some help?',
    text: 'There’s no rush. We can read this screen to you, or you can ask us a question.',
    actions: [
      { label: 'Read this screen to me', onPress: () => void speak(words) },
      {
        label: 'Ask a question',
        kind: 'secondary',
        onPress: () => {
          go('Ask');
          startAsking();
        },
      },
      ...(contact ? [{ label: contactLabel(contact), kind: 'secondary' as const, onPress: callContact }] : []),
      { label: 'No, I’m all right', kind: 'secondary' },
    ],
  });
};

/** Notices taps that hit nothing, and long pauses on screens that are waiting for an answer. */
export const StuckWatch = ({ children }: { children: ReactNode }) => {
  const watch = useRef(startWatch(Date.now()));
  const down = useRef<{ x: number; y: number } | null>(null);
  const hit = useRef(false);

  useEffect(() => {
    if (!isOn('stuckHelp')) return;
    const offHit = onHit(() => {
      hit.current = true;
      watch.current = tapped(watch.current, true, Date.now());
    });
    const offNav = nav.addListener('state', () => {
      watch.current = startWatch(Date.now());
    });
    const timer = setInterval(() => {
      const { waiting, dialog } = getLive();
      if (dialog || !seemsStuck(watch.current, waiting, Date.now())) return;
      // Offered once on each screen, so it never nags.
      watch.current = { ...watch.current, offered: true, misses: [] };
      offerHelp();
    }, 1000);
    return () => {
      offHit();
      offNav();
      clearInterval(timer);
    };
  }, []);

  const released = (x: number, y: number) => {
    const from = down.current;
    down.current = null;
    // A finger that moved was scrolling, not pressing.
    const still = from !== null && Math.hypot(x - from.x, y - from.y) < 12;
    watch.current = { ...watch.current, lastTouch: Date.now() };
    // A quick press can be reported just after the finger lifts.
    setTimeout(() => {
      if (still && !hit.current) watch.current = tapped(watch.current, false, Date.now());
      hit.current = false;
    }, 150);
  };

  if (!isOn('stuckHelp')) return <View style={styles.fill}>{children}</View>;

  // Only watches. It never takes a touch away from what was pressed.
  const web = {
    onMouseDown: (event: { clientX: number; clientY: number; target: Element }) => {
      if (/^(?:INPUT|TEXTAREA)$/.test(event.target.tagName)) hit.current = true;
      down.current = { x: event.clientX, y: event.clientY };
    },
    onMouseUp: (event: { clientX: number; clientY: number }) => released(event.clientX, event.clientY),
    onKeyDown: () => {
      watch.current = { ...watch.current, lastTouch: Date.now() };
    },
  };
  return (
    <View
      style={styles.fill}
      {...(Platform.OS === 'web' ? (web as object) : null)}
      onTouchStart={(event: GestureResponderEvent) => {
        down.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
      }}
      onTouchEnd={(event: GestureResponderEvent) => released(event.nativeEvent.pageX, event.nativeEvent.pageY)}
    >
      {children}
    </View>
  );
};

const styles = StyleSheet.create({ fill: { flex: 1 } });
