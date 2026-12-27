import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { PREVIEW, PRICE } from '../config';
import { SOURCES } from '../content/sources';
import {
  checkCode,
  type CodeKind,
  deleteFromServer,
  findBackup,
  restoreBackup,
  saveBackup,
  sendCode,
  stopBackup,
} from '../lib/backup';
import { longDate, monthYear } from '../lib/dates';
import { dropAllPhotos } from '../lib/photos';
import {
  buy,
  type BuyOutcome,
  checkSubscription,
  currentPrice,
  monthAfter,
  openCancel,
  restorePurchase,
} from '../lib/purchase';
import { hasServer } from '../lib/supabase';
import { go, openTab } from '../nav/nav';
import { setHealthConsent } from '../state/actions';
import { showDialog, showNotice } from '../state/live';
import { eraseState, getState, setState, useApp } from '../state/store';
import { useSubscription } from '../state/subscription';
import { Field, Lines } from '../ui/bits';
import { Button, Choice, LinkButton, Row, Rows } from '../ui/press';
import { Screen } from '../ui/screen';
import { Txt } from '../ui/text';
import { speak } from '../voice/speak';
import {
  AchesQuestion,
  AvoidQuestion,
  CONSENT_TEXT,
  FallenQuestion,
  StandQuestion,
  TEXT_SIZES,
  TextSizeQuestion,
} from './questions';

export const Settings = () => {
  const { textSize, speakSteps, contact, backup } = useApp((state) => state);
  const { active } = useSubscription();
  const rows: [string, string, () => void][] = [
    ['Text size', TEXT_SIZES.find((size) => size.id === textSize)!.name, () => go('TextSize')],
    ['Voice', speakSteps ? 'Reads each step to you' : 'Only when you ask', () => go('Voice')],
    ['Someone you trust', contact?.name ?? 'Nobody yet', () => go('ContactEdit')],
    ['Your answers', 'About you and your health', () => go('Answers')],
    ['Your subscription', active ? 'Active' : 'Not started', () => go('Subscription')],
    ['Backup', backup.on ? 'On' : 'Off', () => go('Backup')],
    ['Privacy', 'What we keep, and how to delete it', () => go('Privacy')],
    ['About Everwell', 'Where our advice comes from', () => go('About')],
  ];
  return (
    <Screen back="Back to Today" title="Settings" speak={rows.map(([title, about]) => `${title}: ${about}`)}>
      <Rows>
        {rows.map(([title, about, open]) => (
          <Row key={title} title={title} about={about} onPress={open} />
        ))}
      </Rows>
    </Screen>
  );
};

export const TextSizeScreen = () => (
  <Screen back="Back to Settings" title="Text size" speak={TEXT_SIZES.map((size) => size.name)}>
    <TextSizeQuestion />
    <Txt>Everwell also follows the text size set on your phone.</Txt>
  </Screen>
);

export const VoiceScreen = () => {
  const speakSteps = useApp((state) => state.speakSteps);
  const made = 'This voice was made by a computer. It isn’t a real person.';
  const silent = 'If you can’t hear anything, check your phone isn’t on silent and turn the volume up.';
  return (
    <Screen
      back="Back to Settings"
      title="Voice"
      speak={['Should we read each step of an exercise to you?', made, silent]}
    >
      <Txt kind="strong">Should we read each step of an exercise to you?</Txt>
      <Choice label="Yes, read each step" chosen={speakSteps} onPress={() => setState({ speakSteps: true })} />
      <Choice label="No, only when I ask" chosen={!speakSteps} onPress={() => setState({ speakSteps: false })} />
      <Button
        kind="secondary"
        label="Hear the voice"
        onPress={() => speak('Hello. There’s no rush. Sit back, get comfortable, and we’ll take it slowly.')}
      />
      <Txt>{made}</Txt>
      <Txt>{silent}</Txt>
    </Screen>
  );
};

export const Answers = () => {
  const consent = useApp((state) => state.healthConsent);
  const name = useApp((state) => state.name);
  const questions = [
    'Your first name',
    ...(consent
      ? [
          'Where do you ache, or feel stiff?',
          'Can you stand without holding on to anything?',
          'Have you fallen in the last year?',
          'Do you have osteoporosis, or weak bones?',
        ]
      : ['May we keep your health answers?']),
  ];
  return (
    <Screen back="Back to Settings" title="Your answers" speak={['Change any of these. It’s saved as you go.', ...questions]}>
      <Txt>Change any of these. It’s saved as you go.</Txt>
      <Field label="Your first name" value={name} onChangeText={(value) => setState({ name: value })} />
      {consent ? (
        <>
          <Txt kind="h2">Where do you ache, or feel stiff?</Txt>
          <AchesQuestion />
          <Txt kind="h2">Can you stand without holding on to anything?</Txt>
          <StandQuestion />
          <Txt kind="h2">Have you fallen in the last year?</Txt>
          <FallenQuestion />
          <Txt kind="h2">Do you have osteoporosis, or weak bones?</Txt>
          <AvoidQuestion />
        </>
      ) : (
        <>
          <Txt kind="h2">May we keep your health answers?</Txt>
          {CONSENT_TEXT.map((line) => (
            <Txt key={line}>{line}</Txt>
          ))}
          <Txt>Until you say yes, we only show movements you can do sitting down.</Txt>
          <Button label="Yes, keep them on this phone" onPress={() => setHealthConsent(true)} />
        </>
      )}
    </Screen>
  );
};

const BUY_WORDS: Record<Exclude<BuyOutcome, 'cancelled'>, { title: string; text: string }> = {
  bought: { title: 'Thank you', text: 'Your subscription has started.' },
  pending: { title: 'Nearly there', text: 'Your payment is waiting to be approved. We’ll start as soon as it is.' },
  failed: { title: 'That didn’t work', text: 'You haven’t been charged. Please try again in a few minutes.' },
  'no-store': {
    title: PREVIEW ? 'Not in this preview' : 'We can’t reach the app store',
    text: PREVIEW
      ? 'On a phone, this opens Apple’s or Google’s own payment screen. Nothing has been charged.'
      : 'You haven’t been charged. Check your internet and try again.',
  },
};

export const SubscriptionScreen = () => {
  const { active, ending, renews } = useSubscription();
  const [price, setPrice] = useState(PRICE);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void currentPrice().then(setPrice);
    void checkSubscription();
  }, []);

  const start = async () => {
    setBusy(true);
    const outcome = await buy();
    setBusy(false);
    if (outcome !== 'cancelled') showDialog({ ...BUY_WORDS[outcome], actions: [{ label: 'Close' }] });
  };

  const cancel = async () => {
    if (!(await openCancel()))
      showDialog({
        title: 'How to cancel',
        text: 'Open your phone’s app store, press your picture, then Subscriptions, then Everwell, then Cancel.',
        actions: [{ label: 'Close' }],
      });
  };

  if (active) {
    const when = renews ? longDate(renews) : null;
    const line = ending
      ? `You’ve cancelled. You can carry on using everything until ${when ?? 'the end of this month'}.`
      : `${price} a month. ${when ? `Your next payment is on ${when}.` : ''}`;
    return (
      <Screen back="Back to Settings" title="Your subscription" speak={[line]}>
        <Txt kind="big">{line}</Txt>
        {ending ? null : <Button kind="secondary" label="Cancel my subscription" onPress={cancel} />}
        <Txt>If you cancel, your notes stay on this phone, and the scam check and emergency help still work.</Txt>
      </Screen>
    );
  }

  const next = longDate(monthAfter(new Date()));
  const lines = [
    `If you start today, you pay ${price} now, then ${price} on ${next}, and the same every month until you cancel.`,
    'You can cancel at any time, here in Settings. You won’t be charged again.',
  ];
  return (
    <Screen back="Back" title="Your subscription" speak={[`${price} a month`, ...lines]}>
      <Txt kind="h1">{price} a month</Txt>
      {lines.map((line) => (
        <Txt key={line} kind="big">
          {line}
        </Txt>
      ))}
      <Button label={busy ? 'One moment' : `Start for ${price} a month`} onPress={start} disabled={busy} />
      <Txt>Your reminders, the scam check, calling someone you trust and emergency help are always free.</Txt>
      <LinkButton
        label="I’ve already paid"
        onPress={async () => {
          await restorePurchase();
          showNotice('We’ve checked with the app store.');
        }}
      />
      <LinkButton label="Cancel my subscription" onPress={cancel} />
    </Screen>
  );
};

export const BackupScreen = () => {
  const backup = useApp((state) => state.backup);
  const consent = useApp((state) => state.healthConsent);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<CodeKind | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const attempt = async (work: () => Promise<void>, words: string) => {
    setBusy(true);
    setProblem('');
    try {
      await work();
    } catch {
      setProblem(words);
    }
    setBusy(false);
  };

  if (!hasServer()) {
    const text = 'Backup isn’t switched on in this version. Everything you tell us stays on this phone.';
    return (
      <Screen back="Back to Settings" title="Backup" speak={[text]}>
        <Txt>{text}</Txt>
      </Screen>
    );
  }

  if (backup.on) {
    const last = backup.last ? `Last saved on ${longDate(backup.last)}.` : '';
    return (
      <Screen back="Back to Settings" title="Backup is on" speak={[last]}>
        <Txt>{last} It saves by itself when you close the app.</Txt>
        <Txt>Photos aren’t backed up. They stay on this phone.</Txt>
        {problem ? <Txt kind="strong">{problem}</Txt> : null}
        <Button
          label="Save now"
          disabled={busy}
          onPress={() => attempt(saveBackup, 'We couldn’t save it. Check your internet and try again.')}
        />
        <Button
          kind="secondary"
          label="Turn off and delete the backup"
          disabled={busy}
          onPress={() => attempt(stopBackup, 'We couldn’t delete it. Check your internet and try again.')}
        />
      </Screen>
    );
  }

  const finish = async () => {
    await checkCode(email.trim(), code.trim(), sent!);
    const found = await findBackup();
    if (!found) return saveBackup();
    showDialog({
      title: 'We found an earlier backup',
      text: `It was saved on ${longDate(found.updated)}. Using it replaces what’s on this phone now.`,
      actions: [
        { label: 'Use the backup', onPress: () => restoreBackup(found) },
        { label: 'Keep this phone’s', kind: 'secondary', onPress: () => void saveBackup() },
      ],
    });
  };

  const what = [
    `We’ll keep a copy of what you’ve told us${consent ? ', including your health answers and pain diary,' : ''} on a protected computer in the UK or EU.`,
    'You’ll need it if you lose this phone or get a new one. You can delete it at any time.',
  ];
  return (
    <Screen back="Back to Settings" title={sent ? 'Type the code we sent' : 'Back up Everwell'} speak={sent ? [] : what} page={sent ?? 'email'} waiting>
      {sent ? (
        <>
          <Txt>It’s in an email to {email.trim()}. It has six numbers. Never read it out to anyone who rings you.</Txt>
          <Field label="The code" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" />
          {problem ? <Txt kind="strong">{problem}</Txt> : null}
          <Button
            label="Turn on backup"
            disabled={busy}
            onPress={() => attempt(finish, 'That code didn’t work. Check it, or ask for a new one.')}
          />
          <LinkButton label="Send a new code" onPress={() => setSent(null)} />
        </>
      ) : (
        <>
          {what.map((line) => (
            <Txt key={line}>{line}</Txt>
          ))}
          <Field
            label="Your email address"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
          />
          {problem ? <Txt kind="strong">{problem}</Txt> : null}
          <Button
            label="Send me a code"
            disabled={busy}
            onPress={() =>
              /^\S+@\S+\.\S+$/.test(email.trim())
                ? attempt(async () => setSent(await sendCode(email.trim())), 'We couldn’t send it. Check your internet and try again.')
                : setProblem('Please check the email address.')
            }
          />
        </>
      )}
    </Screen>
  );
};

const PRIVACY = [
  'What you tell us stays on this phone, unless you turn on backup.',
  'When you ask a question we can’t answer ourselves, your words go to an AI company called Anthropic. They don’t go with your name.',
  'When you use Show me or Is this real?, your photo or message goes there too. Everwell doesn’t keep it. Anthropic may hold a copy for up to 30 days.',
  'Your reminders are kept on this phone, and the phone rings them itself. They’re only sent when you ask a question about them.',
  'We never show adverts, and we never sell what we know about you.',
];

export const PrivacyScreen = () => {
  const consent = useApp((state) => state.healthConsent);

  const wipe = async () => {
    try {
      await deleteFromServer();
    } catch {
      showDialog({
        title: 'We couldn’t reach the backup',
        text: 'Nothing has been deleted yet. Check your internet and try again, so your backup goes too.',
        actions: [{ label: 'Close' }],
      });
      return;
    }
    dropAllPhotos();
    await eraseState();
    openTab('Setup');
  };

  return (
    <Screen back="Back to Settings" title="Privacy" speak={PRIVACY}>
      <Lines items={PRIVACY} />
      {consent ? (
        <Button
          kind="secondary"
          label="Delete my health answers"
          onPress={() =>
            showDialog({
              title: 'Delete your health answers?',
              text: 'This also deletes your sessions and pain diary. We’ll only show movements you can do sitting down. It can’t be undone.',
              actions: [
                { label: 'Keep them' },
                {
                  label: 'Delete them',
                  kind: 'warning',
                  onPress: () => {
                    setHealthConsent(false);
                    showNotice('Your health answers are deleted');
                  },
                },
              ],
            })
          }
        />
      ) : null}
      <Button
        kind="warning"
        label="Delete everything"
        onPress={() =>
          showDialog({
            title: 'Delete everything?',
            text: `This deletes everything you’ve told us${getState().backup.on ? ', your photos in Everwell and your backup' : ' and your photos in Everwell'}. It can’t be undone. It doesn’t cancel your subscription.`,
            actions: [{ label: 'Keep everything' }, { label: 'Delete everything', kind: 'stop', onPress: wipe }],
          })
        }
      />
    </Screen>
  );
};

export const About = () => {
  const lines = [
    'Everwell gives general information. It doesn’t diagnose or treat anything, and it doesn’t replace your GP, pharmacist or physiotherapist.',
    'Fixed rules choose your movements, not AI.',
  ];
  return (
    <Screen back="Back to Settings" title="About Everwell" speak={lines}>
      {PREVIEW ? (
        <Txt kind="strong">This is a preview. The movements and health advice still have to be approved.</Txt>
      ) : null}
      {lines.map((line) => (
        <Txt key={line}>{line}</Txt>
      ))}
      <Txt kind="h2">Where our advice comes from</Txt>
      <Lines
        items={Object.values(SOURCES).map(
          (source) => `${source.name}: ${source.title}${source.reviewed ? `, reviewed ${monthYear(source.reviewed)}` : ''}`,
        )}
      />
      <Txt kind="meta">Version 0.1.0</Txt>
    </Screen>
  );
};

