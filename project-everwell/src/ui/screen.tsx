import { useIsFocused } from '@react-navigation/native';
import { type ReactNode, useEffect, useRef } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';
import { back as goBack } from '../nav/nav';
import { setLive, type Way } from '../state/live';
import { speak as say, stopSpeaking } from '../voice/speak';
import { Txt } from './text';
import { colour, MARGIN, WIDTH } from './theme';

interface Props {
  /** Everything on the screen worth hearing, in order. */
  speak: (string | undefined | null | false)[];
  title?: string;
  /** In the top corner. The first word shows, and all of it is read out. */
  back?: string | false;
  onBack?: () => void;
  /** Takes the place of Back, such as Stop in a session. */
  corner?: Way;
  /** Waiting for an answer. Leave out for exercises and reading, where a pause is normal. */
  waiting?: boolean;
  /** Read this out as soon as it appears, and again whenever `page` changes. */
  aloud?: boolean;
  /** Changes when the screen moves on to something new, such as the next step. */
  page?: string | number;
  children: ReactNode;
}

export const joined = (parts: Props['speak']): string =>
  parts
    .filter((part): part is string => Boolean(part))
    .map((part) => (/[.!?:]$/.test(part.trim()) ? part.trim() : `${part.trim()}.`))
    .join(' ');

/** One job, one main button, the same margins, and something for Listen to read. */
export const Screen = ({ speak, title, back, onBack, corner, waiting = false, aloud, page, children }: Props) => {
  const focused = useIsFocused();
  const scroll = useRef<ScrollViewInstance>(null);
  const words = joined([title, ...speak]);

  useEffect(() => {
    if (focused) setLive({ words, waiting });
  }, [focused, words, waiting]);

  // Always the newest one, so Back does what this screen means by it now.
  const way = useRef<Way | null>(null);
  way.current = corner ?? (back ? { label: back, run: onBack ?? goBack } : null);
  const { label, icon, warning } = way.current ?? {};
  useEffect(() => {
    if (focused) setLive({ way: label ? { label, icon, warning, run: () => way.current?.run() } : null });
  }, [focused, label, icon, warning]);

  // Whatever was being read stops as soon as something else is showing.
  useEffect(() => {
    if (!focused) return;
    if (aloud) void say(words);
    else stopSpeaking();
  }, [focused, page, aloud]);

  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [page]);

  return (
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scroll} style={styles.fill} keyboardShouldPersistTaps="handled">
        <View style={styles.column}>
          {title ? (
            <Txt kind="h1" style={styles.title}>
              {title}
            </Txt>
          ) : null}
          {children}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colour.page },
  column: {
    paddingHorizontal: MARGIN,
    paddingTop: 12,
    paddingBottom: 40,
    width: '100%',
    maxWidth: WIDTH,
    alignSelf: 'center',
    gap: 18,
    overflow: 'hidden',
  },
  title: { paddingBottom: 2 },
});
