import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ai } from '../ai/client';
import { AiError, FAILURES } from '../ai/failures';
import { isOn, PREVIEW } from '../config';
import type { ScamAlert, StoryKind } from '../content/alerts';
import { SOURCES } from '../content/sources';
import { call, callContact, contactLabel } from '../lib/call';
import { dropPhoto, takePhoto } from '../lib/photos';
import { back, go, openTab } from '../nav/nav';
import { findSigns, mergeSigns, REPORT, SCAM_QUESTIONS, type SignId, SIGNS, VERDICTS, verdictFor } from '../rules/scam';
import { liveAlerts, refreshAlerts, storiesOf } from '../state/alerts';
import { showNotice } from '../state/live';
import { useApp } from '../state/store';
import { DraftNote, Lines, SpeakField } from '../ui/bits';
import { Card } from '../ui/card';
import { Icon } from '../ui/icon';
import { Button, LinkButton, Press, Row, Rows } from '../ui/press';
import { Screen } from '../ui/screen';
import { Txt } from '../ui/text';
import { colour, RADIUS, RADIUS_SMALL } from '../ui/theme';
import { PHOTO_PROBLEMS } from './reminders';

/** Keeps a phone number on one line. */
const unbroken = (number: string): string => number.replace(/ /g, '\u00a0');

const byline = (story: ScamAlert): string => `${SOURCES[story.source].name}, ${story.sourceDate}`;

/** One story. The lead is set larger, on black. */
export const StoryCard = ({ story, lead }: { story: ScamAlert; lead?: boolean }) => (
  <Press
    onPress={() => go('Story', { id: story.id })}
    style={({ pressed }) => [styles.story, lead && styles.lead, pressed && (lead ? styles.leadPressed : styles.pressed)]}
  >
    <Txt kind={lead ? 'h2' : 'strong'} colour={lead ? colour.onMain : undefined} aria-level={3}>
      {story.title}
    </Txt>
    <View style={styles.under}>
      <Txt kind="meta" colour={lead ? colour.onMain : undefined} style={styles.grow}>
        {byline(story)}
      </Txt>
      <Icon name="next" size={lead ? 22 : 18} ink={lead ? colour.accent : colour.quiet} />
    </View>
  </Press>
);

/** Marks anything no person has written yet. It can only appear in preview builds. */
const StoryDraft = ({ story }: { story: ScamAlert | undefined }) =>
  PREVIEW && story && !story.writtenBy ? (
    <DraftNote text="Draft. A person has to write these before they go live." />
  ) : null;

const KINDS: readonly { id: StoryKind; label: string; about: string }[] = [
  { id: 'latest', label: 'Latest', about: 'Going round now.' },
  { id: 'trickiest', label: 'Trickiest', about: 'These fool careful people.' },
];
const FEW = 3;

const ScamNews = ({ kind, onKind }: { kind: StoryKind; onKind: (kind: StoryKind) => void }) => {
  const alerts = useApp((state) => state.alerts);
  const [all, setAll] = useState(false);
  const stories = storiesOf({ alerts }, kind);
  return (
    <Rows>
      <Txt kind="h2" style={styles.heading}>
        Scam news
      </Txt>
      <View style={styles.switch} role="radiogroup">
        {KINDS.map(({ id, label }) => (
          <Press
            key={id}
            onPress={() => {
              setAll(false);
              onKind(id);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: id === kind }}
            aria-checked={id === kind}
            style={[styles.side, id === kind && styles.sideOn]}
          >
            <Txt kind={id === kind ? 'tabOn' : 'tab'}>{label}</Txt>
          </Press>
        ))}
      </View>
      {stories.length > 0 ? (
        <>
          <Txt>{KINDS.find(({ id }) => id === kind)!.about}</Txt>
          {stories.slice(0, all ? undefined : FEW).map((story, i) => (
            <StoryCard key={story.id} story={story} lead={i === 0} />
          ))}
          {stories.length > FEW && !all ? <LinkButton label="Show more" onPress={() => setAll(true)} /> : null}
          <StoryDraft story={stories[0]} />
        </>
      ) : (
        <Txt>There’s nothing here yet. We only show scam news that a person has written and checked.</Txt>
      )}
    </Rows>
  );
};

export const ScamsTab = () => {
  const saved = useApp((state) => state.alerts);
  const [kind, setKind] = useState<StoryKind>('latest');
  useEffect(() => {
    void refreshAlerts();
  }, []);
  const stories = storiesOf({ alerts: saved }, kind);
  const about = 'Don’t reply or pay. Check it here first.';
  return (
    <Screen
      title="Scams"
      speak={[
        'Not sure about something?',
        about,
        `Scam news, ${kind}`,
        ...stories.slice(0, FEW).map((story) => story.title),
      ]}
      waiting
    >
      <Card paper="accent">
        <View style={styles.words}>
          <Txt kind="h1" aria-level={2}>
            Not sure about something?
          </Txt>
          <Txt>{about}</Txt>
        </View>
        <Button label="Check it now" onPress={() => go(isOn('isThisReal') ? 'Real' : 'ScamCheck')} />
      </Card>
      <ScamNews kind={kind} onKind={setKind} />
      <Rows>
        <Txt kind="h2" style={styles.heading}>
          More
        </Txt>
        <Row title="Report a scam" onPress={() => go('Report')} />
        <Row title="A family safe phrase" onPress={() => go('Steps', { id: 'safe-phrase' })} />
      </Rows>
    </Screen>
  );
};

export const Story = ({ id }: { id: string }) => {
  const saved = useApp((state) => state.alerts);
  const story = liveAlerts({ alerts: saved }).find((alert) => alert.id === id);
  if (!story)
    return (
      <Screen back="Back" title="That story has gone" speak={['It isn’t in the news any more.']}>
        <Txt>It isn’t in the news any more.</Txt>
      </Screen>
    );
  return (
    <Screen
      back="Back"
      speak={[
        story.title,
        story.happening,
        story.why && `Why it fools people. ${story.why}`,
        'How to spot it',
        ...story.spot,
        'What to do',
        ...story.todo,
      ]}
    >
      <Txt kind="h1">{story.title}</Txt>
      <Txt kind="big">{story.happening}</Txt>
      {story.why ? (
        <Card paper="accent" style={styles.why}>
          <Txt kind="h3">Why it fools people</Txt>
          <Txt>{story.why}</Txt>
        </Card>
      ) : null}
      <Txt kind="h2">How to spot it</Txt>
      <Lines items={story.spot} />
      <Txt kind="h2">What to do</Txt>
      <Lines items={story.todo} />
      <Button icon="phone" label={`Call my bank on ${REPORT.bank}`} onPress={() => call('your bank', REPORT.bank)} />
      <Button kind="secondary" label="Report it" onPress={() => go('Report')} />
      <Txt kind="meta">
        Source: {byline(story)}.{story.writtenBy ? ` Written by ${story.writtenBy}.` : ''}
      </Txt>
      <StoryDraft story={story} />
    </Screen>
  );
};

export const Real = () => {
  const [message, setMessage] = useState('');
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState('');

  const check = async (image: string | null) => {
    setWorking(true);
    setProblem('');
    const here = findSigns(message);
    let found: string[] = [];
    let aiHelped = false;
    try {
      found = (await ai<'real'>({ task: 'real', message, image })).signs;
      aiHelped = true;
    } catch (error) {
      if (!message.trim()) {
        setProblem(`${FAILURES[error instanceof AiError ? error.why : 'failed']} You can still use the three questions below.`);
        setWorking(false);
        return;
      }
    }
    setWorking(false);
    go('RealResult', { message: message.trim(), signs: mergeSigns(here, found), aiHelped });
  };

  const photo = async (from: 'camera' | 'library') => {
    const taken = await takePhoto(from);
    if (taken === null) return;
    if (typeof taken === 'string') return setProblem(PHOTO_PROBLEMS[taken]);
    await check(taken.base64);
    dropPhoto(taken.uri);
  };

  if (working)
    return (
      <Screen title="We’re checking it" speak={['Don’t reply or press anything in it yet']} page="working">
        <Txt>Don’t reply or press anything in it yet.</Txt>
      </Screen>
    );

  return (
    <Screen
      back="Back to Scams"
      title="Is this real?"
      speak={['Show us the message or advert, or tell us what it says. We’ll look for warning signs.']}
      page="start"
      waiting
    >
      <Txt>Show us the message or advert, or tell us what it says. We’ll look for warning signs.</Txt>
      {problem ? (
        <Txt kind="strong" accessibilityLiveRegion="polite">
          {problem}
        </Txt>
      ) : null}
      <SpeakField label="What does it say?" value={message} onChange={setMessage} multiline />
      <Button
        label="Check it"
        onPress={() => (message.trim() ? check(null) : showNotice('Tell us what it says, or add a photo.'))}
      />
      <View style={styles.pair}>
        <Button kind="secondary" label="Take a photo" onPress={() => photo('camera')} style={styles.half} />
        <Button kind="secondary" label="Choose a photo" onPress={() => photo('library')} style={styles.half} />
      </View>
      <Rows>
        <Row title="It was a phone call or a visit" onPress={() => go('ScamCheck')} />
        <Row title="It sounded like my family" onPress={() => go('Steps', { id: 'safe-phrase' })} />
      </Rows>
    </Screen>
  );
};

export const RealResult = ({ message, signs, aiHelped }: { message: string; signs: SignId[]; aiHelped: boolean }) => {
  const contact = useApp((state) => state.contact);
  const verdict = verdictFor(signs);
  const { title, advice } = VERDICTS[verdict];
  const lines = signs.map((id) => SIGNS[id].text);
  return (
    <Screen
      back="Back to Scams"
      onBack={() => openTab('Scams')}
      speak={[title, ...lines, advice]}
      aloud
    >
      {message ? (
        <View style={styles.quote}>
          <Txt kind="meta">The message you shared</Txt>
          <Txt numberOfLines={8}>“{message}”</Txt>
        </View>
      ) : null}
      <Txt kind="h1" colour={verdict === 'unsure' ? undefined : colour.red} accessibilityLiveRegion="assertive">
        {title}
      </Txt>
      {lines.length > 0 ? <Lines items={lines} /> : <Txt>We didn’t find the usual signs, but that doesn’t mean it’s all right.</Txt>}
      <Txt kind="strong">{advice}</Txt>
      <Button label={contactLabel(contact)} onPress={callContact} />
      <View style={styles.pair}>
        <Button kind="secondary" label="Call my bank" onPress={() => call('your bank', REPORT.bank)} style={styles.half} />
        <Button kind="secondary" label="Report it" onPress={() => go('Report')} style={styles.half} />
      </View>
      {aiHelped ? null : (
        <Txt kind="meta">We checked this on your phone only, without the internet, so we may have missed something.</Txt>
      )}
    </Screen>
  );
};

const HOWS = ['A phone call', 'A text or WhatsApp', 'An email', 'Someone at my door', 'Something online'];

/** Works without the internet, for everyone. No answer here ever leads to "safe". */
export const ScamCheck = () => {
  const [at, setAt] = useState(0);
  const total = SCAM_QUESTIONS.length + 1;
  const goBack = () => (at === 0 ? back() : setAt(at - 1));

  if (at === 0)
    return (
      <Screen back="Back" onBack={goBack} title="How did they get in touch?" speak={HOWS} page={at} waiting>
        <Txt kind="meta">Question 1 of {total}</Txt>
        <View style={styles.list}>
          {HOWS.map((how) => (
            <Button key={how} kind="secondary" label={how} onPress={() => setAt(1)} />
          ))}
        </View>
      </Screen>
    );

  const question = SCAM_QUESTIONS[at - 1]!;
  return (
    <Screen back="Back" onBack={goBack} title={question.text} speak={['Yes or no?']} page={at} aloud waiting>
      <Txt kind="meta">
        Question {at + 1} of {total}
      </Txt>
      <Button label="Yes" onPress={() => go('ScamResult', { yes: true })} />
      <Button
        kind="secondary"
        label="No"
        onPress={() => (at === SCAM_QUESTIONS.length ? go('ScamResult', { yes: false }) : setAt(at + 1))}
      />
      <Txt>If you’re not certain, press Yes.</Txt>
    </Screen>
  );
};

export const ScamResult = ({ yes }: { yes: boolean }) => {
  const contact = useApp((state) => state.contact);
  const title = yes ? VERDICTS.stop.title : VERDICTS.unsure.title;
  const advice = yes
    ? 'Hang up, or shut the door. Don’t pay, and don’t tell them anything.'
    : 'Check using a number you already trust. Don’t use one they gave you.';
  return (
    <Screen back="Back" speak={[title, advice]} aloud>
      <Txt kind="h1" colour={yes ? colour.red : undefined} accessibilityLiveRegion="assertive">
        {title}
      </Txt>
      <Txt kind="big">{advice}</Txt>
      <Button label={`Call my bank on ${REPORT.bank}`} onPress={() => call('your bank', REPORT.bank)} />
      <Button kind="secondary" label={contactLabel(contact)} onPress={callContact} />
      <Button kind="secondary" label="Report it" onPress={() => go('Report')} />
      <LinkButton label="Finish" onPress={() => openTab('Scams')} />
    </Screen>
  );
};

export const Report = () => {
  const { england, scotland } = REPORT;
  const first = `If you’ve paid, or shared bank details, ring your bank first on ${REPORT.bank}.`;
  const texts = `Forward a scam text to ${REPORT.text}. It’s free.`;
  const danger = 'If someone is at your door or you feel threatened, call 999.';
  return (
    <Screen
      back="Back"
      title="Report a scam"
      speak={[first, `${england.who}, ${england.number}, for ${england.where}`, `${scotland.who}, ${scotland.number}`, texts, danger]}
    >
      <Txt kind="strong">{first}</Txt>
      <Button label={`Call my bank on ${REPORT.bank}`} onPress={() => call('your bank', REPORT.bank)} />
      {[england, scotland].map(({ who, where, number }) => (
        <View key={who} style={styles.list}>
          <Txt kind="h2">{where}</Txt>
          <Button kind="secondary" label={`Call ${who} on ${unbroken(number)}`} onPress={() => call(who, number)} />
        </View>
      ))}
      <Txt kind="h2">Scam texts</Txt>
      <Txt>{texts}</Txt>
      <Txt>{danger}</Txt>
      <Txt>It can happen to anyone, and reporting it helps to stop the next one.</Txt>
    </Screen>
  );
};

const styles = StyleSheet.create({
  list: { gap: 10 },
  words: { gap: 4 },
  grow: { flex: 1 },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  half: { flexBasis: '45%', flexGrow: 1 },
  quote: { backgroundColor: colour.card, borderRadius: RADIUS_SMALL, padding: 20, gap: 4 },
  heading: { paddingTop: 10 },
  switch: { flexDirection: 'row', backgroundColor: colour.soft, borderRadius: 32, padding: 4 },
  side: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', borderRadius: 28 },
  sideOn: { backgroundColor: colour.card },
  story: { backgroundColor: colour.card, borderRadius: RADIUS_SMALL, padding: 20, gap: 6 },
  under: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lead: { backgroundColor: colour.main, borderRadius: RADIUS, padding: 24, gap: 14 },
  leadPressed: { backgroundColor: colour.mainPressed },
  pressed: { backgroundColor: colour.soft },
  why: { gap: 4 },
});
