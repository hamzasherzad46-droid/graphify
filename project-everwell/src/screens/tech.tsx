import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ai } from '../ai/client';
import { AiError, FAILURES } from '../ai/failures';
import { isOn, PREVIEW } from '../config';
import { SOURCES } from '../content/sources';
import { call, callContact, contactLabel } from '../lib/call';
import { longDate } from '../lib/dates';
import { dropPhoto, takePhoto } from '../lib/photos';
import { back, go, openTab } from '../nav/nav';
import { guidesOn } from '../rules/plan';
import { findSigns, mergeSigns, REPORT, SCAM_QUESTIONS, type SignId, SIGNS, VERDICTS, verdictFor } from '../rules/scam';
import { refreshAlerts, liveAlerts } from '../state/alerts';
import { showDialog, showNotice } from '../state/live';
import { useApp } from '../state/store';
import type { ShowMeResult, Turn } from '../../supabase/functions/_shared/contract';
import { Lines, SpeakField } from '../ui/bits';
import { Photo } from '../ui/photo';
import { Button, LinkButton, Row } from '../ui/press';
import { Screen } from '../ui/screen';
import { Txt } from '../ui/text';
import { colour } from '../ui/theme';
import { PHOTO_PROBLEMS } from './memory';

export const TechTab = () => {
  const contact = useApp((state) => state.contact);
  const alerts = useApp((state) => state.alerts);
  const hasAlerts = liveAlerts({ alerts }).length > 0;
  const guides = guidesOn(PREVIEW).length > 0;
  const rows: { title: string; about: string; open: () => void; on: boolean }[] = [
    { title: 'Show me', about: 'Take a photo of anything confusing', open: () => go('ShowMe'), on: true },
    { title: 'Is this real?', about: 'Check a message, advert or call', open: () => go('Real'), on: isOn('isThisReal') },
    { title: 'Scam check', about: 'Three questions about a call, text or visit', open: () => go('ScamCheck'), on: !isOn('isThisReal') },
    { title: 'AI explained', about: 'Five short lessons, read to you', open: () => go('Lessons'), on: isOn('aiExplained') },
    { title: 'Step-by-step guides', about: 'For your phone, tablet, TV or speaker', open: () => go('Devices'), on: guides },
    { title: 'Scam alerts', about: 'What’s going round at the moment', open: () => go('Alerts'), on: hasAlerts },
    { title: 'A family safe phrase', about: 'For when a voice might be copied', open: () => go('Steps', { id: 'safe-phrase' }), on: true },
    { title: 'Report a scam', about: 'Who to ring, and what to do first', open: () => go('Report'), on: true },
  ];
  const showing = rows.filter((row) => row.on);
  return (
    <Screen
      title="Tech help"
      speak={['One step at a time, in plain English.', ...showing.map((row) => `${row.title}. ${row.about}`)]}
      waiting
    >
      <Txt>One step at a time, in plain English.</Txt>
      <Photo name="tablet" height={208} />
      <View>
        {showing.slice(0, 3).map(({ title, about, open }) => (
          <Row key={title} serif title={title} about={about} onPress={open} />
        ))}
      </View>
      <Button kind="secondary" label={contact ? `${contactLabel(contact)} for help` : contactLabel(null)} onPress={callContact} />
      <View>
        {showing.slice(3).map(({ title, about, open }) => (
          <Row key={title} serif title={title} about={about} onPress={open} />
        ))}
      </View>
    </Screen>
  );
};

export const ShowMe = () => {
  const contact = useApp((state) => state.contact);
  const device = useApp((state) => state.device);
  const [asked, setAsked] = useState('');
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<ShowMeResult | null>(null);
  const [history, setHistory] = useState<Turn[]>([]);
  const [problem, setProblem] = useState('');

  const look = async (from: 'camera' | 'library') => {
    const taken = await takePhoto(from);
    if (taken === null) return;
    if (typeof taken === 'string') return setProblem(PHOTO_PROBLEMS[taken]);
    setProblem('');
    setWorking(true);
    try {
      const reply = await ai<'show_me'>({ task: 'show_me', image: taken.base64, asked, device, history });
      setResult(reply);
      setHistory([
        ...history,
        { who: 'person' as const, text: asked || 'What is this?' },
        { who: 'app' as const, text: `${reply.what} ${reply.step}` },
      ].slice(-8));
      setAsked('');
    } catch (error) {
      setProblem(FAILURES[error instanceof AiError ? error.why : 'failed']);
    } finally {
      // Whatever happens, the photo doesn't stay on the phone.
      dropPhoto(taken.uri);
      setWorking(false);
    }
  };

  const restart = () => {
    setResult(null);
    setHistory([]);
  };

  if (working)
    return (
      <Screen title="We’re having a look" speak={['This can take a few seconds']} page="working">
        <Txt>This can take a few seconds.</Txt>
      </Screen>
    );

  const cameras = (
    <>
      <Button label={result ? 'Show us what you see now' : 'Take a photo'} onPress={() => look('camera')} />
      <Button kind="secondary" label="Choose a photo you’ve taken" onPress={() => look('library')} />
    </>
  );

  if (result)
    return (
      <Screen
        back="Back to Tech help"
        speak={[result.what, result.step, !result.sure && !result.scam ? 'We’re not certain about this' : null, result.done ? null : 'What do you see now?']}
        page={history.length}
        aloud
      >
        {result.scam ? (
          <Txt kind="h1" colour={colour.red}>
            Stop. This could be a scam.
          </Txt>
        ) : (
          <Txt kind="h2">{result.what}</Txt>
        )}
        <Txt kind="big">{result.step}</Txt>
        {result.sure || result.scam ? null : <Txt kind="strong">We’re not certain about this one.</Txt>}
        {result.private ? (
          <Txt kind="strong">We can see private details in that photo. Please cover them next time.</Txt>
        ) : null}
        {problem ? <Txt kind="strong">{problem}</Txt> : null}
        {result.scam ? (
          <Button label="Check it with us" onPress={() => go('ScamCheck')} />
        ) : result.done ? (
          <Button label="Finish" onPress={() => openTab('Tech')} />
        ) : (
          <>
            <Txt>Do that, then tell us what you see now.</Txt>
            {cameras}
          </>
        )}
        {result.sure ? null : <Button kind="secondary" label={contactLabel(contact)} onPress={callContact} />}
        <LinkButton label="Start with something else" onPress={restart} />
        <Txt kind="meta">You’re talking to a computer, and it can be wrong.</Txt>
      </Screen>
    );

  const cover = 'Cover any bank details, passwords or codes first.';
  return (
    <Screen
      back="Back to Tech help"
      title="Show me"
      speak={['Take a photo of the screen or gadget that’s confusing you.', cover]}
      page="start"
      waiting
    >
      <Txt>Take a photo of the screen or gadget that’s confusing you.</Txt>
      <Txt kind="strong">{cover}</Txt>
      {problem ? (
        <Txt kind="strong" accessibilityLiveRegion="polite">
          {problem}
        </Txt>
      ) : null}
      {cameras}
      <SpeakField label="What are you trying to do? You can leave this empty." value={asked} onChange={setAsked} />
      <Txt kind="meta">
        We send the photo to a computer that reads it, and Everwell doesn’t keep a copy. There’s more about this in
        Settings, under Privacy.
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
      back="Back to Tech help"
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
      back="Back to Tech help"
      onBack={() => openTab('Tech')}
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
      <LinkButton label="Finish" onPress={() => openTab('Tech')} />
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
          <Button kind="secondary" label={`Call ${who} on ${number}`} onPress={() => call(who, number)} />
        </View>
      ))}
      <Txt kind="h2">Scam texts</Txt>
      <Txt>{texts}</Txt>
      <Txt>{danger}</Txt>
      <Txt>It can happen to anyone, and reporting it helps to stop the next one.</Txt>
    </Screen>
  );
};

export const Alerts = () => {
  const saved = useApp((state) => state.alerts);
  const alerts = liveAlerts({ alerts: saved });
  useEffect(() => {
    void refreshAlerts();
  }, []);
  const [alert, ...older] = alerts;
  if (!alert)
    return (
      <Screen back="Back to Tech help" title="Scam alerts" speak={['There’s nothing new to tell you.']}>
        <Txt>There’s nothing new to tell you.</Txt>
      </Screen>
    );
  return (
    <Screen
      back="Back to Tech help"
      title={alert.title}
      speak={[alert.happening, 'How to spot it', ...alert.spot, 'What to do', ...alert.todo]}
    >
      {alert.writtenBy ? null : (
        <View style={styles.draft}>
          <Txt kind="meta">Example only. A person has to write the real one from the official source.</Txt>
        </View>
      )}
      {alert.published ? <Txt kind="meta">{longDate(alert.published)}</Txt> : null}
      <Txt>{alert.happening}</Txt>
      <Txt kind="h2">How to spot it</Txt>
      <Lines items={alert.spot} />
      <Txt kind="h2">What to do</Txt>
      <Lines items={alert.todo} />
      <Button label={`Call my bank on ${REPORT.bank}`} onPress={() => call('your bank', REPORT.bank)} />
      <Button kind="secondary" label="Report it" onPress={() => go('Report')} />
      <Txt kind="meta">
        Source: {SOURCES[alert.source].name}, {alert.sourceDate}.
        {alert.writtenBy ? ` Written by ${alert.writtenBy}.` : ''}
      </Txt>
      {older.length > 0 ? (
        <View>
          <Txt kind="h2">Earlier alerts</Txt>
          {older.map((old) => (
            <Row
              key={old.id}
              title={old.title}
              note={old.published ? longDate(old.published) : undefined}
              onPress={() =>
                showDialog({ title: old.title, text: `${old.happening} ${old.todo.join(' ')}`, actions: [{ label: 'Close' }] })
              }
            />
          ))}
        </View>
      ) : null}
    </Screen>
  );
};

const styles = StyleSheet.create({
  list: { gap: 12 },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  half: { flexBasis: '45%', flexGrow: 1 },
  quote: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: colour.rule, paddingVertical: 14, gap: 4 },
  draft: { backgroundColor: colour.bar, borderRadius: 6, paddingVertical: 8, paddingHorizontal: 12 },
});
