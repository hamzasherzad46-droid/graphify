import { useIsFocused } from '@react-navigation/native';
import { type ReactNode, useEffect, useRef } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { back as goBack } from '../nav/nav';
import { setLive } from '../state/live';
import { speak as say, stopSpeaking } from '../voice/speak';
import { LinkButton } from './press';
import { Txt } from './text';
import { colour, MARGIN, WIDTH } from './theme';

interface Props {
  /** Everything on the screen worth hearing, in order. */
  speak: (string | undefined | null | false)[];
  title?: string;
  back?: string | false;
  onBack?: () => void;
  /** Waiting for an answer. Leave out for exercises and reading, where a pause is normal. */
  waiting?: boolean;
  /** Read this out as soon as it appears, and again whenever `page` changes. */
  aloud?: boolean;
  /** Changes when the screen moves on to something new, such as the next step. */
  page?: string | number;
  /** Stays in view above the scrolling part. */
  header?: ReactNode;
  children: ReactNode;
}

export const joined = (parts: Props['speak']): string =>
  parts
    .filter((part): part is string => Boolean(part))
    .map((part) => (/[.!?:]$/.test(part.trim()) ? part.trim() : `${part.trim()}.`))
    .join(' ');

/** One job, one main button, the same margins, and something for Read aloud to read. */
export const Screen = ({ speak, title, back, onBack, waiting = false, aloud, page, header, children }: Props) => {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const scroll = useRef<ScrollViewInstance>(null);
  const words = joined([title, ...speak]);

  useEffect(() => {
    if (focused) setLive({ words, waiting });
  }, [focused, words, waiting]);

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
      {header ? <View style={{ paddingTop: insets.top }}>{header}</View> : null}
      <ScrollView
        ref={scroll}
        style={styles.fill}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingTop: header ? 0 : insets.top + (back === undefined ? 28 : 12) }]}
      >
        {back ? <LinkButton label={back} onPress={onBack ?? goBack} style={styles.back} /> : null}
        {title ? <Txt kind="h1">{title}</Txt> : null}
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colour.page },
  content: {
    paddingHorizontal: MARGIN,
    paddingBottom: 32,
    gap: 16,
    width: '100%',
    maxWidth: WIDTH,
    alignSelf: 'center',
    overflow: 'hidden',
  },
  back: { marginBottom: -8 },
});
