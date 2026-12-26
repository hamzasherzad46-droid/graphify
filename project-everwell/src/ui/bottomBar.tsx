import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { go, nav, openTab, type Tab, TABS } from '../nav/nav';
import { finishAsking, isListening, startAsking, useAsk } from '../state/ask';
import { clearOldNotice, getLive, setLive, showNotice, useLive } from '../state/live';
import { speak, stopSpeaking, useSpeaking } from '../voice/speak';
import { Button, Press } from './press';
import { joined } from './screen';
import { Txt } from './text';
import { colour, MARGIN, WIDTH } from './theme';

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

/** The same on every screen, in the same place: Read aloud, Ask, and the four tabs. */
export const BottomBar = () => {
  const insets = useSafeAreaInsets();
  const speaking = useSpeaking();
  const { phase } = useAsk();
  const { root, top } = useRoute();
  const notice = useLive((live) => live.notice);
  const listening = phase === 'listening';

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
            <Txt kind="tabOn" capped colour={listening ? colour.onGreen : colour.green}>
              {listening ? 'I’ve finished' : 'Ask'}
            </Txt>
          </Press>
        </View>
        {root === 'Setup' ? null : (
          <View style={styles.tabs} role="tablist">
            {TABS.map((tab) => (
              <TabButton key={tab.id} {...tab} active={root === tab.id} />
            ))}
          </View>
        )}
      </View>
    </View>
  );
};

const TabButton = ({ id, label, active }: { id: Tab; label: string; active: boolean }) => (
  <Press
    onPress={() => openTab(id)}
    accessibilityRole="tab"
    accessibilityState={{ selected: active }}
    aria-selected={active}
    style={[styles.tab, active && styles.activeTab]}
  >
    <Txt kind={active ? 'tabOn' : 'tab'} capped>
      {label}
    </Txt>
  </Press>
);

const styles = StyleSheet.create({
  bar: { backgroundColor: colour.bar, borderTopWidth: 1, borderTopColor: colour.rule, paddingTop: 12 },
  inner: { width: '100%', maxWidth: WIDTH, alignSelf: 'center', paddingHorizontal: MARGIN, gap: 6 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 8 },
  grow: { flex: 1 },
  tools: { flexDirection: 'row', gap: 12 },
  tool: {
    flex: 1,
    minHeight: 56,
    paddingHorizontal: 6,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: colour.green,
    borderRadius: 6,
    backgroundColor: colour.page,
  },
  listening: { backgroundColor: colour.green },
  pressed: { backgroundColor: colour.chosen },
  tabs: { flexDirection: 'row', justifyContent: 'space-between' },
  tab: {
    minHeight: 56,
    minWidth: 56,
    justifyContent: 'center',
    alignItems: 'center',
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  activeTab: { borderBottomColor: colour.green },
});
