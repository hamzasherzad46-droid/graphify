import { StyleSheet, View } from 'react-native';
import { AREAS } from '../content/routines';
import { setHealth } from '../state/actions';
import { setState, useApp } from '../state/store';
import type { Avoid, TextSize } from '../state/types';
import { Chip, Choice } from '../ui/press';
import { Txt } from '../ui/text';

/** The setup questions. Settings shows the same ones, so an answer can be changed at any time. */

export const TEXT_SIZES: readonly { id: TextSize; name: string }[] = [
  { id: 'standard', name: 'Standard' },
  { id: 'large', name: 'Large' },
  { id: 'largest', name: 'Largest' },
];

export const TextSizeQuestion = () => {
  const size = useApp((state) => state.textSize);
  return (
    <View style={styles.list} role="radiogroup">
      {TEXT_SIZES.map(({ id, name }) => (
        <Choice key={id} label={name} chosen={size === id} onPress={() => setState({ textSize: id })} />
      ))}
      <Txt>These words change as you choose, so you can see which is easiest to read.</Txt>
    </View>
  );
};

export const AchesQuestion = () => {
  const aches = useApp((state) => state.health.aches);
  return (
    <View style={styles.grid}>
      {AREAS.map(({ id, name }) => (
        <Chip
          key={id}
          many
          label={name}
          chosen={aches.includes(id)}
          onPress={() =>
            setHealth({ aches: aches.includes(id) ? aches.filter((area) => area !== id) : [...aches, id] })
          }
          style={styles.half}
        />
      ))}
    </View>
  );
};

interface YesNo {
  value: boolean | null;
  onChange: (value: boolean) => void;
  yes: string;
  no: string;
}

export const YesNoQuestion = ({ value, onChange, yes, no }: YesNo) => (
  <View style={styles.list} role="radiogroup">
    <Choice label={yes} chosen={value === true} onPress={() => onChange(true)} />
    <Choice label={no} chosen={value === false} onPress={() => onChange(false)} />
  </View>
);

export const StandQuestion = () => (
  <YesNoQuestion
    value={useApp((state) => state.health.canStand)}
    onChange={(canStand) => setHealth({ canStand })}
    yes="Yes, I can"
    no="No, or I’m not sure"
  />
);

export const FallenQuestion = () => {
  const fallen = useApp((state) => state.health.fallen);
  return (
    <View style={styles.list}>
      <YesNoQuestion value={fallen} onChange={(value) => setHealth({ fallen: value })} yes="Yes" no="No" />
      {fallen ? (
        <Txt>
          Thank you for telling us. Please ask your GP for a falls check, even if you weren’t hurt. We’ll keep to
          seated movements for now.
        </Txt>
      ) : null}
    </View>
  );
};

const AVOIDS: readonly { id: Avoid; name: string }[] = [
  { id: 'bend', name: 'Bending forwards' },
  { id: 'twist', name: 'Twisting' },
  { id: 'lift', name: 'Lifting things' },
  { id: 'neck', name: 'Moving my neck' },
];

export const AvoidQuestion = () => {
  const { osteoporosis, avoid } = useApp((state) => state.health);
  return (
    <View style={styles.list}>
      <YesNoQuestion
        value={osteoporosis}
        onChange={(value) => setHealth({ osteoporosis: value })}
        yes="Yes, or I’m not sure"
        no="No"
      />
      <Txt kind="strong">Has anyone told you to avoid any of these?</Txt>
      {AVOIDS.map(({ id, name }) => (
        <Choice
          key={id}
          many
          label={name}
          chosen={avoid.includes(id)}
          onPress={() => setHealth({ avoid: avoid.includes(id) ? avoid.filter((a) => a !== id) : [...avoid, id] })}
        />
      ))}
    </View>
  );
};

export const CONSENT_TEXT = [
  'The next questions are about your health. We use your answers to choose movements that suit you.',
  'They stay on this phone. We don’t send them to anyone, and we never sell them.',
  'You can change your mind and delete them at any time, in Settings.',
];

const styles = StyleSheet.create({
  list: { gap: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  half: { flexBasis: '45%', flexGrow: 1 },
});
