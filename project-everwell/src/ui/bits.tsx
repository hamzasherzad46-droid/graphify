import { type ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, TextInput, type TextInputProps, View } from 'react-native';
import { PREVIEW } from '../config';
import { isApproved, type Signed } from '../content/signoff';
import { type SourceId, SOURCES } from '../content/sources';
import { monthYear } from '../lib/dates';
import { noteHit } from '../state/live';
import { useApp } from '../state/store';
import { listen, LISTEN_PROBLEMS, type ListenProblem } from '../voice/listen';
import { stopSpeaking } from '../voice/speak';
import { Button } from './press';
import { Txt } from './text';
import { colour, font, RADIUS, SCALE } from './theme';

export const Rule = () => <View style={styles.rule} />;

export const Group = ({ children }: { children: ReactNode }) => <View style={styles.group}>{children}</View>;

/** A list with a thin rule above every line. */
export const Lines = ({ items }: { items: readonly string[] }) => (
  <View accessibilityRole="list">
    {items.map((item) => (
      <View key={item} style={styles.line}>
        <Txt>{item}</Txt>
      </View>
    ))}
    <Rule />
  </View>
);

/** Marks anything a qualified person hasn't approved. It can only appear in preview builds. */
export const Draft = ({ item, by }: { item: Signed; by: string }) =>
  PREVIEW && !isApproved(item) ? (
    <View style={styles.draft}>
      <Txt kind="meta">Draft. Still to be approved by {by}.</Txt>
    </View>
  ) : null;

/** Where health content comes from, and when a person last checked it. */
export const Sources = ({ ids, item }: { ids: readonly SourceId[]; item?: Signed }) => (
  <View style={styles.sources}>
    <Txt kind="meta">
      Source: {ids.map((id) => `${SOURCES[id].name}, “${SOURCES[id].title}”`).join('; ')}.
    </Txt>
    {ids.map((id) => SOURCES[id].reviewed).filter(Boolean).length > 0 ? (
      <Txt kind="meta">
        Page last reviewed {monthYear(ids.map((id) => SOURCES[id].reviewed ?? '').sort()[ids.length - 1]!)}.
      </Txt>
    ) : null}
    {item?.signOff ? (
      <Txt kind="meta">
        Checked for Everwell by {item.signOff.name}, {item.signOff.role}, {monthYear(item.signOff.date)}.
      </Txt>
    ) : null}
  </View>
);

export const Field = ({ label, ...rest }: TextInputProps & { label: string }) => {
  const scale = SCALE[useApp((state) => state.textSize)];
  const [active, setActive] = useState(false);
  return (
    <View style={styles.field}>
      <Txt kind="strong">{label}</Txt>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colour.soft}
        {...rest}
        onPressIn={noteHit}
        onFocus={() => {
          noteHit();
          setActive(true);
        }}
        onBlur={() => setActive(false)}
        style={[
          styles.input,
          { fontSize: 20 * scale, minHeight: 60 * scale },
          rest.multiline && { minHeight: 120 * scale, textAlignVertical: 'top' },
          active && styles.active,
        ]}
      />
    </View>
  );
};

interface SpeakProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Words added to what's there, or replacing it. */
  add?: boolean;
  multiline?: boolean;
  placeholder?: string;
}

/** Type it, or say it. What was heard goes in the box, so it can be read and put right. */
export const SpeakField = ({ label, value, onChange, add, multiline, placeholder }: SpeakProps) => {
  const [stop, setStop] = useState<(() => void) | null>(null);
  const [problem, setProblem] = useState<ListenProblem | null>(null);
  const [heard, setHeard] = useState(false);
  const running = useRef<(() => void) | null>(null);
  useEffect(() => () => running.current?.(), []);

  const start = () => {
    stopSpeaking();
    setProblem(null);
    setHeard(false);
    const before = add && value ? `${value.trim()} ` : '';
    const halt = listen({
      onWords: (words) => {
        setHeard(true);
        onChange(before + words);
      },
      onEnd: (why) => {
        running.current = null;
        setStop(null);
        if (why) setProblem(why);
      },
    });
    running.current = halt;
    setStop(() => halt);
  };

  return (
    <View style={styles.group}>
      <Field
        label={label}
        value={value}
        placeholder={placeholder}
        multiline={multiline}
        onChangeText={(words) => {
          setHeard(false);
          onChange(words);
        }}
      />
      <Button
        kind="secondary"
        icon={stop ? 'quiet' : 'mic'}
        label={stop ? 'Stop listening' : 'Say it instead'}
        onPress={stop ?? start}
      />
      <View accessibilityLiveRegion="polite">
        {stop ? <Txt kind="meta">Listening. Speak when you’re ready.</Txt> : null}
        {problem ? <Txt>{LISTEN_PROBLEMS[problem]}</Txt> : null}
        {heard && !stop ? <Txt kind="strong">We’ve written down what we heard. Is it right?</Txt> : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  rule: { height: 1, backgroundColor: colour.rule },
  group: { gap: 12 },
  line: { paddingVertical: 12, borderTopWidth: 1, borderTopColor: colour.rule },
  draft: { backgroundColor: colour.bar, borderRadius: RADIUS, paddingVertical: 10, paddingHorizontal: 14 },
  sources: { gap: 4, paddingTop: 12, borderTopWidth: 1, borderTopColor: colour.rule },
  field: { gap: 8 },
  input: {
    borderWidth: 2,
    borderColor: colour.edge,
    borderRadius: RADIUS,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: font.body,
    color: colour.text,
    backgroundColor: colour.onMain,
  },
  active: { borderColor: colour.main, borderWidth: 3, paddingHorizontal: 13, paddingVertical: 11 },
});
