import { Linking, Platform } from 'react-native';
import { PREVIEW } from '../config';
import { getState } from '../state/store';
import { closeDialog, showDialog } from '../state/live';
import { go } from '../nav/nav';

const showNumber = (name: string, number: string, text: string) =>
  showDialog({ title: `Ring ${name}`, big: number, text, actions: [{ label: 'Close' }] });

/** Opens the phone with the number filled in. If it can't, the number is shown in large print. */
export const call = async (name: string, number: string): Promise<void> => {
  if (Platform.OS === 'web') {
    showNumber(
      name,
      number,
      PREVIEW
        ? 'On a phone, this button starts the call. Nothing has been rung from this preview.'
        : 'Dial this number on your phone.',
    );
    return;
  }
  try {
    await Linking.openURL(`tel:${number.replace(/[^\d+*#]/g, '')}`);
  } catch {
    showNumber(name, number, 'We couldn’t start the call. Dial this number yourself.');
  }
};

export const contactLabel = (contact: { name: string } | null): string =>
  contact ? `Call ${contact.name}` : 'Add someone you trust';

/** One tap to the trusted contact, or a way to add one. */
export const callContact = (): void => {
  const { contact } = getState();
  if (contact) void call(contact.name, contact.phone);
  else
    showDialog({
      title: 'Someone you trust',
      text: 'Add a relative or friend, and we’ll put a button here to call them.',
      actions: [
        {
          label: 'Add them now',
          onPress: () => {
            closeDialog();
            go('ContactEdit');
          },
        },
        { label: 'Not now', kind: 'secondary' },
      ],
    });
};
