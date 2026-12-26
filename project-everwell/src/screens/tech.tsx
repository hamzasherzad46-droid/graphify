import { useState } from 'react';
import { View } from 'react-native';
import type { ShowMeResult, Turn } from '../../supabase/functions/_shared/contract';
import { ai } from '../ai/client';
import { AiError, FAILURES } from '../ai/failures';
import { isOn, PREVIEW } from '../config';
import { callContact, contactLabel } from '../lib/call';
import { dropPhoto, takePhoto } from '../lib/photos';
import { go, openTab } from '../nav/nav';
import { guidesOn } from '../rules/plan';
import { useApp } from '../state/store';
import { SpeakField } from '../ui/bits';
import { Photo } from '../ui/photo';
import { Button, LinkButton, Row } from '../ui/press';
import { Screen } from '../ui/screen';
import { Txt } from '../ui/text';
import { colour } from '../ui/theme';
import { PHOTO_PROBLEMS } from './memory';

export const TechTab = () => {
  const contact = useApp((state) => state.contact);
  const rows = [
    { title: 'Step-by-step guides', about: 'For your phone, tablet, TV or speaker', open: () => go('Devices'), on: guidesOn(PREVIEW).length > 0 },
    { title: 'AI explained', about: 'Five short lessons, read to you', open: () => go('Lessons'), on: isOn('aiExplained') },
  ].filter((row) => row.on);
  const about = 'Confused by a screen or a gadget? Take a photo, and we’ll go through it one step at a time.';
  return (
    <Screen
      tab="Tech"
      title="Tech help"
      speak={[about, 'Show me', ...rows.map((row) => `${row.title}. ${row.about}`)]}
      waiting
      top={
        <>
          <Txt>{about}</Txt>
          <Button icon="camera" label="Show me" onPress={() => go('ShowMe')} />
        </>
      }
    >
      <Photo name="tablet" height={216} flush />
      <View>
        {rows.map(({ title, about: more, open }) => (
          <Row key={title} title={title} about={more} onPress={open} />
        ))}
      </View>
      <Button
        kind="secondary"
        icon={contact ? 'phone' : undefined}
        label={contact ? `${contactLabel(contact)} for help` : contactLabel(null)}
        onPress={callContact}
      />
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
      <Button icon="camera" label={result ? 'Show us what you see now' : 'Take a photo'} onPress={() => look('camera')} />
      <Button kind="secondary" label="Choose a photo you’ve taken" onPress={() => look('library')} />
    </>
  );

  if (result)
    return (
      <Screen
        back="Back to Tech"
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
      back="Back to Tech"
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
