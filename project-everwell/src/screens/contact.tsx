import { useState } from 'react';
import { View } from 'react-native';
import { back } from '../nav/nav';
import { showNotice } from '../state/live';
import { getState, setState } from '../state/store';
import { Field } from '../ui/bits';
import { Button, LinkButton } from '../ui/press';
import { Screen } from '../ui/screen';
import { Txt } from '../ui/text';

const looksLikeNumber = (phone: string) => phone.replace(/\D/g, '').length >= 3 && /^[\d+()\s-]+$/.test(phone.trim());

/** Shared by setup and Settings. `onSaved` runs once a name and number are both there. */
export const ContactForm = ({ onSaved, saveLabel }: { onSaved: () => void; saveLabel: string }) => {
  const { contact } = getState();
  const [name, setName] = useState(contact?.name ?? '');
  const [phone, setPhone] = useState(contact?.phone ?? '');
  const [problem, setProblem] = useState('');

  const save = () => {
    if (!name.trim()) return setProblem('Please add their name.');
    if (!looksLikeNumber(phone)) return setProblem('Please check the phone number. It should only have digits.');
    setState({ contact: { name: name.trim(), phone: phone.trim() } });
    onSaved();
  };

  return (
    <View style={{ gap: 16 }}>
      <Field label="Their name" value={name} onChangeText={setName} autoComplete="off" />
      <Field
        label="Their phone number"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="off"
      />
      {problem ? (
        <Txt kind="strong" accessibilityLiveRegion="polite">
          {problem}
        </Txt>
      ) : null}
      <Button label={saveLabel} onPress={save} />
    </View>
  );
};

export const ContactEdit = () => {
  const { contact } = getState();
  return (
    <Screen
      back="Back"
      title="Someone you trust"
      speak={['We’ll put a button in the Tech tab that calls them. They won’t be told, and we never contact them ourselves.']}
      waiting
    >
      <Txt>We’ll put a button in the Tech tab that calls them. They won’t be told, and we never contact them ourselves.</Txt>
      <ContactForm
        saveLabel="Save"
        onSaved={() => {
          back();
          showNotice('Saved');
        }}
      />
      {contact ? (
        <LinkButton
          label={`Remove ${contact.name}`}
          onPress={() => {
            setState({ contact: null });
            back();
            showNotice(`${contact.name} removed`);
          }}
        />
      ) : null}
    </Screen>
  );
};
