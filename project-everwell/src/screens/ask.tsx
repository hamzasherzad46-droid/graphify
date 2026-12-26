import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { FAILURES } from '../ai/failures';
import { CANT_GET_UP, GETTING_UP } from '../content/pages';
import { areaById } from '../content/routines';
import { canShow } from '../content/signoff';
import { call, callContact, contactLabel } from '../lib/call';
import { longDate } from '../lib/dates';
import { back, go, openTab, push, swap } from '../nav/nav';
import { whenWords } from '../rules/reminders';
import { whyNot } from '../rules/secrets';
import { ask, type AskReply, clearAsk, finishAsking, typeInstead, useAsk } from '../state/ask';
import { useApp } from '../state/store';
import { Field, Lines } from '../ui/bits';
import { Icon } from '../ui/icon';
import { Button, LinkButton } from '../ui/press';
import { Screen } from '../ui/screen';
import { Txt } from '../ui/text';
import { colour } from '../ui/theme';
import { LISTEN_PROBLEMS } from '../voice/listen';

const EXAMPLES = ['Remind me to ring the surgery at 9', 'Who has my spare key?', 'My neck is stiff', 'Is this message a scam?'];
const COMPUTER = 'You’re talking to a computer, and it can be wrong.';

interface Shown {
  title: string;
  lines: string[];
  steps?: string[];
  button?: { label: string; onPress: () => void };
  second?: { label: string; onPress: () => void };
  computer?: boolean;
}

const show = (reply: AskReply, contact: { name: string } | null): Shown => {
  const helper = { label: contactLabel(contact), onPress: callContact };
  switch (reply.kind) {
    case 'emergency':
      return { title: '', lines: [] };
    case 'save':
      return {
        title: 'Shall we save this?',
        lines: [`“${reply.text}”`, ...(reply.when ? [`${whenWords(reply.when, new Date())}.`] : [])],
        button: { label: 'Check it and save it', onPress: () => push('Remember', { text: reply.text, ...reply.when }) },
      };
    case 'secret':
      return { title: 'We won’t keep that', lines: [whyNot(reply.secret)] };
    case 'note':
      return {
        title: reply.note.text,
        lines: [reply.note.when ? `${whenWords(reply.note.when, new Date())}.` : `You added this on ${longDate(reply.note.at)}.`],
        button: { label: 'See all reminders', onPress: () => push('Notes') },
      };
    case 'noNote':
      return {
        title: 'You haven’t added that yet',
        lines: ['If you find out, add it and you can ask us next time.'],
        button: { label: 'Add a reminder', onPress: () => push('Remember') },
      };
    case 'ache': {
      if (!reply.area)
        return {
          title: 'Where does it ache?',
          lines: ['We can help with your neck, shoulders, back, hips, knees and hands. For anywhere else, ask your GP or pharmacist.'],
          button: { label: 'Show me the list', onPress: () => openTab('Move') },
        };
      const { area } = reply;
      return {
        title: `Is it ${areaById(area).yours}?`,
        lines: ['We’ll ask a few safety questions first, then show you some gentle movements.'],
        button: { label: 'Yes, start', onPress: () => push('Check', { area }) },
        second: { label: 'No, somewhere else', onPress: () => openTab('Move') },
      };
    }
    case 'scam':
      return {
        title: 'Let’s check it together',
        lines: ['Don’t reply, press anything or pay until we have.'],
        button: { label: 'Check it now', onPress: () => push('ScamCheck') },
        second: { label: 'Someone has my money or details', onPress: () => push('Report') },
      };
    case 'guide':
      return {
        title: reply.guide.title,
        lines: ['We can show you how, one step at a time.'],
        button: { label: 'Show me the steps', onPress: () => push('Guide', { id: reply.guide.id }) },
      };
    case 'page':
      return {
        title: reply.page.title,
        lines: [reply.page.short],
        button: { label: 'Read the whole page', onPress: () => push('Page', { id: reply.page.id }) },
      };
    case 'health':
      return {
        title: 'Ask your GP or pharmacist',
        lines: ['We can’t answer questions about your health. If it can’t wait, call 111.'],
        button: { label: 'Call 111', onPress: () => call('111', '111') },
      };
    case 'answer':
      return {
        title: reply.answer || 'Here’s how',
        lines: reply.sure ? [] : ['We’re not certain about this, so check before you rely on it.'],
        steps: reply.steps,
        computer: true,
        ...(reply.sure ? {} : { second: helper }),
      };
    case 'unsure':
      return {
        title: 'We don’t know that one',
        lines: ['Try asking in a different way, or ask someone you trust.'],
        button: helper,
      };
    case 'failed':
      return { title: 'Sorry', lines: [FAILURES[reply.why]] };
    case 'locked':
      return {
        title: 'That needs a subscription',
        lines: ['Your reminders, the scam check and emergency help still work without one.'],
        button: { label: 'See what it costs', onPress: () => push('Subscription') },
      };
  }
};

const AskSteps = ({ steps }: { steps: string[] }) => {
  const [at, setAt] = useState(-1);
  if (at < 0) return <Button label="Show me the steps" onPress={() => setAt(0)} />;
  return (
    <View style={styles.steps}>
      <Txt kind="meta">
        Step {at + 1} of {steps.length}
      </Txt>
      <Txt kind="big" accessibilityLiveRegion="polite">
        {steps[at]}
      </Txt>
      <View style={styles.buttons}>
        <Button kind="secondary" label="Back" onPress={() => setAt(at - 1)} style={styles.small} />
        {at < steps.length - 1 ? (
          <Button label="Next" onPress={() => setAt(at + 1)} style={styles.grow} />
        ) : (
          <Button label="Finish" onPress={back} style={styles.grow} />
        )}
      </View>
    </View>
  );
};

export const Ask = () => {
  const { phase, said, reply, problem } = useAsk();
  const contact = useApp((state) => state.contact);
  const [typed, setTyped] = useState('');
  useEffect(() => clearAsk, []);

  // 999 is on screen straight away, with nothing in between.
  useEffect(() => {
    if (reply?.kind === 'emergency') swap('Emergency', { which: reply.which });
  }, [reply]);

  const typeBox = (
    <View style={styles.steps}>
      <Field
        label="Your question"
        value={typed}
        onChangeText={setTyped}
        returnKeyType="send"
        onSubmitEditing={() => typed.trim() && ask(typed)}
      />
      <Button
        kind={phase === 'idle' ? 'primary' : 'secondary'}
        label="Ask this"
        onPress={() => {
          if (!typed.trim()) return;
          void ask(typed);
          setTyped('');
        }}
      />
    </View>
  );

  if (phase === 'listening')
    return (
      <Screen title="We’re listening" speak={['Press I’ve finished when you’re done']} page="listening">
        <View style={styles.mic} aria-hidden importantForAccessibility="no-hide-descendants">
          <Icon name="mic" size={56} />
        </View>
        <Txt kind={said ? 'h2' : 'big'} accessibilityLiveRegion="polite">
          {said ? `“${said}”` : 'Speak when you’re ready.'}
        </Txt>
        <Button label="I’ve finished" onPress={finishAsking} />
        <Button kind="secondary" label="I’d rather type" onPress={typeInstead} />
      </Screen>
    );

  if (phase === 'thinking')
    return (
      <Screen title="Just a moment" speak={['We’re finding an answer']} page="thinking">
        <Txt kind="big">“{said}”</Txt>
        <Txt>We’re finding an answer.</Txt>
      </Screen>
    );

  if (phase === 'done' && reply && reply.kind !== 'emergency') {
    const shown = show(reply, contact);
    return (
      <Screen
        back="Close"
        speak={[shown.title, ...shown.lines, shown.steps?.length ? 'We can show you the steps.' : null]}
        page={said}
        aloud
      >
        <View>
          <Txt kind="meta">You asked</Txt>
          <Txt>“{said}”</Txt>
        </View>
        <View style={styles.answer}>
          <Txt kind={shown.title.length > 60 ? 'h2' : 'h1'}>{shown.title}</Txt>
          {shown.lines.map((line) => (
            <Txt key={line} kind="big">
              {line}
            </Txt>
          ))}
        </View>
        {shown.steps && shown.steps.length > 0 ? <AskSteps steps={shown.steps} /> : null}
        {shown.button ? <Button {...shown.button} /> : null}
        {shown.second ? <Button kind="secondary" {...shown.second} /> : null}
        {shown.computer ? <Txt kind="meta">{COMPUTER}</Txt> : null}
        <Txt kind="meta">Not what you said? Press Ask and try again.</Txt>
        {typeBox}
      </Screen>
    );
  }

  return (
    <Screen
      back="Close"
      title="What would you like to know?"
      speak={['Press Ask and talk. You could say', ...EXAMPLES, COMPUTER]}
      waiting
    >
      {problem ? (
        <Txt kind="strong" accessibilityLiveRegion="polite">
          {LISTEN_PROBLEMS[problem]}
        </Txt>
      ) : (
        <Txt>Press Ask and talk, or type it here.</Txt>
      )}
      {typeBox}
      <Txt kind="h2">You could say</Txt>
      <Lines items={EXAMPLES.map((example) => `“${example}”`)} />
      <Txt kind="meta">{COMPUTER}</Txt>
    </Screen>
  );
};

const EMERGENCIES = {
  medical: {
    title: 'Call 999 now',
    text: ['If you have chest pain, can’t breathe or think it’s a stroke, call 999 straight away.', 'Sit down and stay where you are. Unlock the door if you can do it safely.'],
  },
  fall: {
    title: 'If you can’t get up, call 999',
    text: ['Call 999 too if you may have hurt your head, back, neck or hip.'],
  },
  crisis: {
    title: 'Please talk to someone now',
    text: ['Samaritans will listen at any time, day or night, and it’s free to ring.', 'You can also call 111 and choose the mental health option. If you’re in danger now, call 999.'],
  },
  unwell: {
    title: 'Sit down and rest',
    text: ['Stop for today. Have a drink of water and stay near a phone.', 'If you don’t feel better in a few minutes, call 111. If you have chest pain or can’t breathe, call 999.'],
  },
} as const;

/** Shown without asking the AI, and it works without the internet. */
export const EmergencyScreen = ({ which }: { which: keyof typeof EMERGENCIES }) => {
  const contact = useApp((state) => state.contact);
  const { title } = EMERGENCIES[which];
  const canGetUp = which === 'fall' && canShow(GETTING_UP);
  const text = [...EMERGENCIES[which].text, ...(canGetUp ? ['If you’re not hurt, we can show you how to get up.'] : [])];
  const serious = which !== 'unwell';
  return (
    <Screen speak={[title, ...text]} aloud>
      <Txt kind="h1" colour={serious ? colour.red : undefined} accessibilityLiveRegion="assertive">
        {title}
      </Txt>
      {text.map((line) => (
        <Txt key={line} kind="big">
          {line}
        </Txt>
      ))}
      {which === 'crisis' ? (
        <>
          <Button label="Call Samaritans on 116 123" onPress={() => call('Samaritans', '116 123')} />
          <Button kind="secondary" label="Call 111" onPress={() => call('111', '111')} />
        </>
      ) : null}
      {which === 'unwell' ? <Button label="Call 111" onPress={() => call('111', '111')} /> : null}
      <Button kind="stop" label="Call 999" onPress={() => call('999', '999')} />
      {canGetUp ? (
        <Button kind="secondary" label="Show me how to get up" onPress={() => go('Steps', { id: 'getting-up' })} />
      ) : null}
      {which === 'fall' && canShow(CANT_GET_UP) ? (
        <Button kind="secondary" label="What to do while I wait" onPress={() => go('Steps', { id: 'cant-get-up' })} />
      ) : null}
      {contact ? <Button kind="secondary" label={contactLabel(contact)} onPress={callContact} /> : null}
      <LinkButton label="I don’t need this" onPress={() => openTab('Today')} />
    </Screen>
  );
};

const styles = StyleSheet.create({
  steps: { gap: 12 },
  mic: {
    width: 128,
    height: 128,
    borderRadius: 64,
    marginVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colour.accent,
  },
  buttons: { flexDirection: 'row', gap: 12 },
  small: { minWidth: 104 },
  grow: { flex: 1 },
  answer: { gap: 10 },
});
