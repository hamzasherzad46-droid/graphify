import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { PREVIEW } from '../config';
import { openTab } from '../nav/nav';
import { setHealthConsent } from '../state/actions';
import { exampleState } from '../state/example';
import { getState, replaceState, setState, useApp } from '../state/store';
import { SpeakField } from '../ui/bits';
import { Photo } from '../ui/photo';
import { Button, LinkButton } from '../ui/press';
import { Screen } from '../ui/screen';
import { Txt } from '../ui/text';
import { ContactForm } from './contact';
import {
  AchesQuestion,
  AvoidQuestion,
  CONSENT_TEXT,
  FallenQuestion,
  StandQuestion,
  TextSizeQuestion,
} from './questions';

interface Page {
  id: string;
  title: string;
  /** Read aloud after the title, and shown under it. */
  text: string[];
  body?: ReactNode;
  number?: number;
  /** The page has its own buttons. */
  own?: ReactNode;
}

const NameQuestion = () => {
  const name = useApp((state) => state.name);
  return <SpeakField label="Your first name" value={name} onChange={(value) => setState({ name: value })} />;
};

const finish = () => {
  setState((state) => ({ setupDone: true, name: state.name.trim().replace(/[.!]+$/, '') }));
  openTab('Today');
};

export const Setup = () => {
  const [at, setAt] = useState(0);
  const consent = useApp((state) => state.healthConsent);
  const next = () => setAt((now) => now + 1);

  const health: Page[] = [
    {
      id: 'aches',
      number: 3,
      title: 'Where do you ache, or feel stiff?',
      text: ['Choose as many as you like, or none.'],
      body: <AchesQuestion />,
    },
    {
      id: 'stand',
      number: 4,
      title: 'Can you stand without holding on to anything?',
      text: ['If not, we’ll choose movements you can do sitting down.'],
      body: <StandQuestion />,
    },
    { id: 'fallen', number: 5, title: 'Have you fallen in the last year?', text: [], body: <FallenQuestion /> },
    {
      id: 'avoid',
      number: 6,
      title: 'Do you have osteoporosis, or weak bones?',
      text: ['We’ll leave out movements that aren’t suitable.'],
      body: <AvoidQuestion />,
    },
  ];

  const pages: Page[] = [
    {
      id: 'welcome',
      title: 'Welcome to Everwell',
      text: [
        'A little help each day to move, remember and stay safe from scams.',
      ],
      own: (
        <>
          <Button label="Start" onPress={next} />
          {PREVIEW ? (
            <Button
              kind="secondary"
              label="Look around with an example"
              onPress={() => {
                replaceState(exampleState(new Date()));
                openTab('Today');
              }}
            />
          ) : null}
        </>
      ),
    },
    { id: 'name', number: 1, title: 'What should we call you?', text: [], body: <NameQuestion /> },
    {
      id: 'size',
      number: 2,
      title: 'Which size is easiest to read?',
      text: [],
      body: <TextSizeQuestion />,
    },
    {
      id: 'consent',
      title: 'May we keep your health answers?',
      text: CONSENT_TEXT,
      own: (
        <>
          <Button
            label="Yes, keep them on this phone"
            onPress={() => {
              setHealthConsent(true);
              next();
            }}
          />
          <Button
            kind="secondary"
            label="No, don’t ask me"
            onPress={() => {
              setHealthConsent(false);
              next();
            }}
          />
          <Txt>If you say no, we’ll only show gentle movements you can do sitting down.</Txt>
        </>
      ),
    },
    ...(consent ? health : []),
    {
      id: 'contact',
      number: 7,
      title: 'Is there someone you trust to help?',
      text: ['We’ll put a button in the Tech tab that calls them.'],
      own: (
        <>
          <ContactForm saveLabel="Save and finish" onSaved={finish} />
          <LinkButton label="Skip this question" onPress={finish} />
        </>
      ),
    },
  ];

  const page = pages[Math.min(at, pages.length - 1)]!;
  const words = page.text.map((line) => <Txt key={line}>{line}</Txt>);
  const first = at === 0;
  return (
    <Screen
      title={first ? undefined : page.title}
      speak={[first && page.title, page.number ? `Question ${page.number} of 7` : null, ...page.text]}
      page={page.id}
      aloud={at > 0}
      waiting
      back={at > 0 ? 'Back' : undefined}
      onBack={() => setAt(at - 1)}
    >
      {page.number ? <Txt kind="meta">Question {page.number} of 7</Txt> : null}
      {first ? (
        <>
          <Photo name="garden" height={330} />
          <View style={styles.welcome}>
            <Txt kind="title">{page.title}</Txt>
            <Txt kind="big">{page.text[0]}</Txt>
          </View>
        </>
      ) : (
        words
      )}
      {page.body}
      <View style={styles.buttons}>
        {page.own ?? (
          <>
            <Button label="Next" onPress={next} />
            <LinkButton label="Skip this question" onPress={() => skip(page.id, next)} />
          </>
        )}
      </View>
    </Screen>
  );
};

/** Skipping clears the answer, which leaves the safest choice. */
const skip = (id: string, next: () => void) => {
  const { health } = getState();
  if (id === 'name') setState({ name: '' });
  if (id === 'aches') setState({ health: { ...health, aches: [] } });
  if (id === 'stand') setState({ health: { ...health, canStand: null } });
  if (id === 'fallen') setState({ health: { ...health, fallen: null } });
  if (id === 'avoid') setState({ health: { ...health, osteoporosis: null, avoid: [] } });
  next();
};

const styles = StyleSheet.create({ buttons: { gap: 12, marginTop: 4 }, welcome: { gap: 8 } });
