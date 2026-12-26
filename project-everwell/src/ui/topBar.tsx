import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { go, useRoute } from '../nav/nav';
import { finishAsking, isListening, startAsking, useAsk } from '../state/ask';
import { getLive, showNotice, useLive } from '../state/live';
import { useApp } from '../state/store';
import { speak, stopSpeaking, useSpeaking } from '../voice/speak';
import { Icon } from './icon';
import type { IconName } from './icons';
import { Press } from './press';
import { joined } from './screen';
import { Txt } from './text';
import { colour, MARGIN, SCALE, TOUCH, WIDTH } from './theme';

let toldAboutSilent = false;
/** True while Ask is being held down. */
let holding = false;

/** "Back to Settings" shows as "Back". Screen readers still hear all of it. */
const short = (label: string): string => (/^(?:Back|Leave)\b/.test(label) ? label.split(' ')[0]! : label);

interface PillProps {
  icon: IconName;
  label: string;
  said?: string;
  paper?: string;
  ink?: string;
  bare: boolean;
}

const Pill = ({ icon, label, ink = colour.text, bare }: PillProps) => (
  <>
    {bare ? null : <Icon name={icon} size={22} ink={ink} />}
    <Txt kind="tabOn" capped numberOfLines={1} colour={ink}>
      {label}
    </Txt>
  </>
);

/** Listen and Ask, in the same corner of every screen. The other corner is the way out. */
export const TopBar = () => {
  const insets = useSafeAreaInsets();
  const speaking = useSpeaking();
  const { phase } = useAsk();
  const { top } = useRoute();
  const way = useLive((live) => live.way);
  const asking = useLive((live) => live.dialog !== null);
  const size = useApp((state) => state.textSize);
  const listening = phase === 'listening';
  // On a small phone, or with bigger words, there's only room for the words.
  const bare = useWindowDimensions().width / Math.min(SCALE[size], 1.1) < 375;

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
    <View style={[styles.bar, asking && styles.behind, { paddingTop: insets.top + 10 }]}>
      <View style={styles.inner}>
        {way ? (
          <Press
            onPress={way.run}
            accessibilityLabel={way.label}
            style={({ pressed }) => [styles.pill, way.warning && styles.warning, pressed && styles.pressed]}
          >
            <Pill
              icon={way.icon ?? 'back'}
              label={short(way.label)}
              ink={way.warning ? colour.red : colour.text}
              bare={bare && way.icon !== undefined}
            />
          </Press>
        ) : null}
        <View style={styles.gap} />
        <Press onPress={readAloud} style={({ pressed }) => [styles.pill, pressed && styles.pressed]}>
          <Pill icon={speaking ? 'quiet' : 'speaker'} label={speaking ? 'Quiet' : 'Listen'} bare={bare} />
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
          style={({ pressed }) => [styles.pill, styles.ask, pressed && styles.askPressed]}
        >
          <Pill icon={listening ? 'quiet' : 'mic'} label="Ask" bare={bare} />
        </Press>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  bar: { backgroundColor: colour.page, paddingBottom: 8 },
  // The page colour as it looks under a dialog's shade.
  behind: { backgroundColor: '#777877' },
  inner: {
    width: '100%',
    maxWidth: WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: MARGIN - 4,
  },
  gap: { flex: 1 },
  pill: {
    minHeight: TOUCH,
    minWidth: TOUCH,
    paddingHorizontal: 16,
    borderRadius: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: colour.card,
  },
  pressed: { backgroundColor: colour.soft },
  warning: { backgroundColor: colour.redSoft },
  ask: { backgroundColor: colour.accent },
  askPressed: { backgroundColor: colour.accentPressed },
});
