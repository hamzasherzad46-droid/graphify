import { useEffect, useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { go, nav, openTab, type Tab, TABS } from '../nav/nav';
import { finishAsking, isListening, startAsking, useAsk } from '../state/ask';
import { clearOldNotice, getLive, setLive, showNotice, useLive } from '../state/live';
import { speak, stopSpeaking, useSpeaking } from '../voice/speak';
import { Icon } from './icon';
import type { IconName } from './icons';
import { Button, Press } from './press';
import { joined } from './screen';
import { Txt } from './text';
import { colour, FIELD, MARGIN, RADIUS, type, WIDTH } from './theme';

let toldAboutSilent = false;
/** True while Ask is being held down. */
let holding = false;

const useRoute = () => {
  const [route, setRoute] = useState<{ root: string; top: string }>({ root: 'Today', top: 'Today' });
  useEffect(() => {
    const read = () => {
      const state = nav.isReady() ? nav.getRootState() : undefined;
      if (state) setRoute({ root: state.routes[0]!.name, top: state.routes[state.index]!.name });
    };
    read();
    return nav.addListener('state', () => {
      read();
      clearOldNotice();
    });
  }, []);
  return route;
};

/** The same on every screen, in the same place: Read aloud, Ask, and the five tabs. */
export const BottomBar = () => {
  const insets = useSafeAreaInsets();
  const speaking = useSpeaking();
  const { phase } = useAsk();
  const { root, top } = useRoute();
  const notice = useLive((live) => live.notice);
  const listening = phase === 'listening';
  const narrow = useWindowDimensions().width < 380;

  const readAloud = () => {
    if (speaking) return stopSpeaking();
    const { dialog, words } = getLive();
    void speak(dialog ? joined([dialog.title, dialog.big, dialog.text]) : words);
    if (Platform.OS === 'ios' && !toldAboutSilent) {
      toldAboutSilent = true;
      showNotice('Can’t hear it? Your iPhone may be on silent.');
    }
  };

  const openAsk = () => {
    if (top !== 'Ask') go('Ask');
    startAsking();
  };

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      <View style={styles.inner}>
        {notice ? (
          <View style={styles.notice} accessibilityLiveRegion="polite">
            <View style={styles.grow}>
              <Txt kind="strong" capped>
                {notice.text}
              </Txt>
            </View>
            {notice.run ? (
              <Button
                kind="secondary"
                label={notice.label ?? 'Undo'}
                onPress={() => {
                  notice.run?.();
                  setLive({ notice: null });
                }}
              />
            ) : (
              <Button kind="secondary" label="Close" onPress={() => setLive({ notice: null })} />
            )}
          </View>
        ) : null}
        <View style={styles.tools}>
          <Press onPress={readAloud} style={({ pressed }) => [styles.tool, pressed && styles.pressed]}>
            <Icon name={speaking ? 'quiet' : 'speaker'} />
            <Txt kind="tabOn" capped>
              {speaking ? 'Stop reading' : 'Read aloud'}
            </Txt>
          </Press>
          <Press
            onPress={() => (isListening() ? finishAsking() : openAsk())}
            onLongPress={
              // Browsers only allow the microphone after a full click.
              Platform.OS === 'web'
                ? undefined
                : () => {
                    holding = true;
                    openAsk();
                  }
            }
            delayLongPress={300}
            onPressOut={() => {
              // Letting go means "I've finished". After a quick tap it keeps listening.
              if (!holding) return;
              holding = false;
              finishAsking();
            }}
            accessibilityHint="Hold it and talk, or press once to start and once to finish"
            style={({ pressed }) => [styles.tool, listening && styles.listening, pressed && styles.pressed]}
          >
            <Icon name="mic" ink={listening ? colour.onMain : colour.text} />
            <Txt kind="tabOn" capped colour={listening ? colour.onMain : colour.text}>
              {listening ? 'I’ve finished' : 'Ask'}
            </Txt>
          </Press>
        </View>
        {root === 'Setup' ? null : (
          <View style={styles.tabs} role="tablist">
            {TABS.map((tab) => (
              <TabButton key={tab.id} {...tab} active={root === tab.id} narrow={narrow} />
            ))}
          </View>
        )}
      </View>
    </View>
  );
};

interface TabProps {
  id: Tab;
  label: string;
  icon: IconName;
  active: boolean;
  /** On a small phone the five names only fit at their normal size. */
  narrow: boolean;
}

/** The tab you're in has a filled patch and heavier words, so it doesn't depend on seeing the colour. */
const TabButton = ({ id, label, icon, active, narrow }: TabProps) => (
  <Press
    onPress={() => openTab(id)}
    accessibilityRole="tab"
    accessibilityState={{ selected: active }}
    aria-selected={active}
    style={styles.tab}
  >
    <View style={[styles.patch, active && { backgroundColor: FIELD[id].paper }]}>
      <Icon name={icon} size={26} ink={active ? FIELD[id].ink : colour.tab} />
    </View>
    <Txt
      kind={active ? 'tabOn' : 'tab'}
      capped
      numberOfLines={1}
      maxFontSizeMultiplier={narrow ? 1 : 1.1}
      style={narrow && styles.narrow}
    >
      {label}
    </Txt>
  </Press>
);

const styles = StyleSheet.create({
  bar: { backgroundColor: colour.page, borderTopWidth: 1, borderTopColor: colour.rule, paddingTop: 10 },
  inner: { width: '100%', maxWidth: WIDTH, alignSelf: 'center', gap: 8 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 4, paddingHorizontal: MARGIN },
  grow: { flex: 1 },
  tools: { flexDirection: 'row', gap: 10, paddingHorizontal: MARGIN - 8 },
  tool: {
    flex: 1,
    minHeight: 56,
    paddingHorizontal: 6,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: RADIUS,
    backgroundColor: colour.bar,
  },
  listening: { backgroundColor: colour.main },
  pressed: { backgroundColor: colour.rule },
  tabs: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 10 },
  tab: { minHeight: 60, minWidth: 56, justifyContent: 'center', alignItems: 'center', gap: 2 },
  narrow: { fontSize: type.tab.size, lineHeight: 22 },
  patch: { width: 56, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
