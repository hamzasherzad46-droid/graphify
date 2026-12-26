import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { back as goBack } from '../nav/nav';
import { Button } from './press';
import { Screen } from './screen';
import { Txt } from './text';
import { colour, font } from './theme';

export interface Step {
  text: string;
  note?: string;
  /** Below the sentence, such as a second button. */
  extra?: ReactNode;
}

interface Props {
  title: string;
  steps: readonly Step[];
  onDone: () => void;
  doneLabel?: string;
  nextLabel?: string;
  backLabel?: string;
  below?: ReactNode;
}

/** How far along someone is, as words and as a row of bars. */
export const Along = ({ at, of, what }: { at: number; of: number; what: string }) => (
  <View style={styles.head}>
    <View style={styles.bars} aria-hidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: of }, (_, i) => (
        <View key={i} style={[styles.bar, i <= at && styles.barOn]} />
      ))}
    </View>
    <Txt kind="meta">
      {what}. Step {at + 1} of {of}
    </Txt>
  </View>
);

/** The one layout for every guide: a sentence at a time, "Step 2 of 6", Next and Back. */
export const Steps = ({
  title,
  steps,
  onDone,
  doneLabel = 'Finish',
  nextLabel = 'Next',
  backLabel = 'Leave this',
  below,
}: Props) => {
  const [at, setAt] = useState(0);
  const step = steps[at]!;
  const last = at === steps.length - 1;
  return (
    <Screen back={backLabel} speak={[`${title}. Step ${at + 1} of ${steps.length}`, step.text, step.note]} aloud={at > 0} page={at}>
      <Along at={at} of={steps.length} what={title} />
      <Txt kind={step.text.length > 90 ? 'h2' : 'h1'} style={styles.step}>
        {step.text}
      </Txt>
      {step.note ? <Txt kind="strong">{step.note}</Txt> : null}
      {step.extra}
      <View style={styles.buttons}>
        <Button kind="secondary" label="Back" onPress={() => (at === 0 ? goBack() : setAt(at - 1))} style={styles.small} />
        <Button label={last ? doneLabel : nextLabel} onPress={() => (last ? onDone() : setAt(at + 1))} style={styles.grow} />
      </View>
      {below}
    </Screen>
  );
};

const styles = StyleSheet.create({
  head: { gap: 10 },
  bars: { flexDirection: 'row', gap: 5 },
  bar: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colour.soft },
  barOn: { backgroundColor: colour.main },
  step: { fontFamily: font.strong },
  buttons: { flexDirection: 'row', gap: 12, marginTop: 8 },
  small: { minWidth: 104 },
  grow: { flex: 1 },
});
