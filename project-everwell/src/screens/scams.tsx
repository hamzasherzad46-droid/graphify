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
import { Lines, SpeakField } from '../ui/bits';
import { Button, LinkButton, Press, Row } from '../ui/press';
import { Screen } from '../ui/screen';
import { Txt } from '../ui/text';
import { colour, FIELD, RADIUS } from '../ui/theme';
import { PHOTO_PROBLEMS } from './memory';

/** Keeps a phone number on one line. */
const unbroken = (number: string): string => number.replace(/ /g, '\u00a0');

const byline = (story: ScamAlert): string => `${SOURCES[story.source].name}, ${story.sourceDate}`;

/** The first story, set large like the front page of a paper. */
export const LeadStory = ({ story }: { story: ScamAlert }) => (
  <Press
    onPress={() => go('Story', { id: story.id })}
    style={({ pressed }) => [styles.lead, pressed && styles.leadPressed]}
  >
    <Txt kind="meta">{byline(story)}</Txt>
    <Txt kind="h2">{story.title}</Txt>
    <Txt>{story.why ?? story.happening.split('. ')[0] + '.'}</Txt>
    <Txt kind="strong" colour={colour.main}>
      Read more
    </Txt>
  </Press>
);

/** Marks anything no person has written yet. It can only appear in preview builds. */
export const StoryDraft = ({ story }: { story: ScamAlert | undefined }) =>
  PREVIEW && story && !story.writtenBy ? (
    <View style={styles.draft}>
      <Txt kind="meta">Draft. A person has to write these from the official source before they go live.</Txt>
    </View>
  ) : null;

const KINDS: readonly { id: StoryKind; label: string; about: string }[] = [
  { id: 'latest', label: 'Latest', about: 'What’s going round at the moment.' },
  { id: 'trickiest', label: 'Trickiest', about: 'These fool careful people, because the usual checks don’t work.' },
];

const ScamNews = ({ kind, onKind }: { kind: StoryKind; onKind: (kind: StoryKind) => void }) => {
  const alerts = useApp((state) => state.alerts);
  const [lead, ...rest] = storiesOf({ alerts }, kind);
  return (
    <View style={styles.news}>
      <Txt kind="h1">Scam news</Txt>
      <View style={styles.switch} role="radiogroup">
        {KINDS.map(({ id, label }) => (
          <Press
            key={id}
            onPress={() => onKind(id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: id === kind }}
            aria-checked={id === kind}
            style={[styles.side, id === kind && styles.sideOn]}
          >
            <Txt kind={id === kind ? 'tabOn' : 'tab'} colour={id === kind ? colour.onMain : colour.text}>
              {label}
            </Txt>
          </Press>
        ))}
      </View>
      {lead ? (
        <>
          <Txt>{KINDS.find(({ id }) => id === kind)!.about}</Txt>
          <StoryDraft story={lead} />
          <LeadStory story={lead} />
          <View>
            {rest.map((story) => (
              <Row
                key={story.id}
                title={story.title}
                about={byline(story)}
                onPress={() => go('Story', { id: story.id })}
              />
            ))}
          </View>
        </>
      ) : (
        <Txt>There’s nothing here yet. We only show scam news that a person has written and checked.</Txt>
      )}
    </View>
  );
};

export const ScamsTab = () => {
  const saved = useApp((state) => state.alerts);
  const [kind, setKind] = useState<StoryKind>('latest');
  useEffect(() => {
    void refreshAlerts();
  }, []);
  const stories = storiesOf({ alerts: saved }, kind);
  const about = 'Not sure about a message, a call or a visit? Don’t reply or pay until you’ve checked.';
  return (
    <Screen
      tab="Scams"
      title="Scams"
      speak={[
        about,
        'Check something now',
        `Scam news, ${kind}`,
        ...stories.map((story) => story.title),
      ]}
      waiting
      top={
        <>
          <Txt colour={FIELD.Scams.ink}>{about}</Txt>
          <Button kind="onDark" label="Check something now" onPress={() => go(isOn('isThisReal') ? 'Real' : 'ScamCheck')} />
        </>
      }
    >
      <ScamNews kind={kind} onKind={setKind} />
      <View>
        <Txt kind="h2" style={styles.heading}>
          More help with scams
        </Txt>
        <Row title="Report a scam" about="Who to ring, and what to do first" onPress={() => go('Report')} />
        <Row
          title="A family safe phrase"
          about="For when a voice might be copied"
          onPress={() => go('Steps', { id: 'safe-phrase' })}
        />
      </View>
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
      <Txt kind="meta">{byline(story)}</Txt>
      <Txt kind="h1">{story.title}</Txt>
      <StoryDraft story={story} />
      <Txt kind="big">{story.happening}</Txt>
      {story.why ? (
        <View style={styles.why}>
          <Txt kind="h3">Why it fools people</Txt>
          <Txt>{story.why}</Txt>
        </View>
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
      <Row title="It was a phone call or a visit" about="Answer three questions instead" onPress={() => go('ScamCheck')} />
      <Row title="It sounded like my family" about="How a safe phrase can help" onPress={() => go('Steps', { id: 'safe-phrase' })} />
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
  list: { gap: 12 },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  half: { flexBasis: '45%', flexGrow: 1 },
  quote: { backgroundColor: colour.bar, borderRadius: RADIUS, padding: 16, gap: 4 },
  draft: { backgroundColor: colour.bar, borderRadius: RADIUS, paddingVertical: 10, paddingHorizontal: 14 },
  heading: { paddingBottom: 10, paddingTop: 8 },
  news: { gap: 14 },
  switch: { flexDirection: 'row', backgroundColor: colour.bar, borderRadius: RADIUS, padding: 4 },
  side: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', borderRadius: RADIUS - 4 },
  sideOn: { backgroundColor: colour.text },
  lead: { borderTopWidth: 4, borderTopColor: colour.text, paddingTop: 14, paddingBottom: 18, gap: 8 },
  leadPressed: { backgroundColor: colour.bar },
  why: { backgroundColor: FIELD.Today.paper, borderRadius: RADIUS, padding: 18, gap: 4 },
});
