import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { back as goBack } from '../nav/nav';
import { Button } from './press';
import { Screen } from './screen';
import { Txt } from './text';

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
  above?: ReactNode;
  below?: ReactNode;
}

/** The one layout for every guide: a sentence at a time, "Step 2 of 6", Next and Back. */
export const Steps = ({
  title,
  steps,
  onDone,
  doneLabel = 'Finish',
  nextLabel = 'Next',
  backLabel = 'Leave this',
  above,
  below,
}: Props) => {
  const [at, setAt] = useState(0);
  const step = steps[at]!;
  const last = at === steps.length - 1;
  return (
    <Screen back={backLabel} speak={[`${title}. Step ${at + 1} of ${steps.length}`, step.text, step.note]} aloud={at > 0} page={at}>
      <View style={styles.head}>
        <Txt kind="strong">{title}</Txt>
        <Txt kind="meta">
          Step {at + 1} of {steps.length}
        </Txt>
      </View>
      {above}
      <Txt kind="big">{step.text}</Txt>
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
  head: { gap: 2 },
  buttons: { flexDirection: 'row', gap: 12, marginTop: 8 },
  small: { minWidth: 116 },
  grow: { flex: 1 },
});
