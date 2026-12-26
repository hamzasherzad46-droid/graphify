import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { PREVIEW } from '../config';
import { DEVICES, type Device, guideById } from '../content/guides';
import { LESSONS, lessonById } from '../content/lessons';
import { canShow } from '../content/signoff';
import { callContact, contactLabel } from '../lib/call';
import { longDate } from '../lib/dates';
import { back, go } from '../nav/nav';
import { guidesOn } from '../rules/plan';
import { finishGuide, finishLesson } from '../state/actions';
import { setState, useApp } from '../state/store';
import { Draft } from '../ui/bits';
import { Button, Row } from '../ui/press';
import { Screen } from '../ui/screen';
import { Steps } from '../ui/steps';
import { Txt } from '../ui/text';
import { colour, RADIUS } from '../ui/theme';

export const Devices = () => {
  const mine = useApp((state) => state.device);
  const guides = guidesOn(PREVIEW);
  const list = DEVICES.filter((device) => guides.some((guide) => guide.device === device.id));
  return (
    <Screen
      back="Back to Tech help"
      title="What would you like help with?"
      speak={list.map((device) => `${device.name}. ${device.hint}`)}
      waiting
    >
      <View>
        {list.map(({ id, name, hint }) => (
          <Row
            key={id}
            title={name}
            about={hint}
            note={mine === id ? 'Yours' : undefined}
            onPress={() => {
              // Today's tips follow the phone someone uses, not a TV they looked up once.
              if (id === 'iphone' || id === 'android') setState({ device: id });
              go('Guides', { device: id });
            }}
          />
        ))}
      </View>
    </Screen>
  );
};

export const Guides = ({ device }: { device: Device }) => {
  const done = useApp((state) => state.guidesDone);
  const { name } = DEVICES.find((d) => d.id === device)!;
  const list = guidesOn(PREVIEW).filter((guide) => guide.device === device);
  return (
    <Screen back="Back" title={name} speak={list.map((guide) => guide.title)} waiting>
      <View>
        {list.map((guide) => (
          <Row
            key={guide.id}
            title={guide.title}
            about={`${guide.minutes} minutes`}
            note={done[guide.id] ? 'Done' : undefined}
            onPress={() => go('Guide', { id: guide.id })}
          />
        ))}
      </View>
    </Screen>
  );
};

/** Another way of finding the same thing, and someone to ring if that doesn't help either. */
const Different = ({ other }: { other: string }) => {
  const contact = useApp((state) => state.contact);
  const [open, setOpen] = useState(false);
  if (!open) return <Button kind="secondary" label="Mine looks different" onPress={() => setOpen(true)} />;
  return (
    <View style={styles.other} accessibilityLiveRegion="polite">
      <Txt>{other}</Txt>
      <Button kind="secondary" label="Show us a photo of it" onPress={() => go('ShowMe')} />
      <Button kind="secondary" label={contactLabel(contact)} onPress={callContact} />
    </View>
  );
};

export const GuideScreen = ({ id }: { id: string }) => {
  const guide = guideById(id);
  if (!guide || !guidesOn(PREVIEW).includes(guide)) return null;
  return (
    <Steps
      title={guide.title}
      backLabel="Back"
      nextLabel="Done, next step"
      doneLabel="All done"
      steps={guide.steps.map((step) => ({
        text: step.text,
        extra: <Different key={step.text} other={step.other} />,
      }))}
      onDone={() => {
        finishGuide(id);
        back();
      }}
      above={
        guide.checked ? null : (
          <View style={styles.draft}>
            <Txt kind="meta">Draft. Still to be tried on a real device.</Txt>
          </View>
        )
      }
      below={
        <Txt kind="meta">
          {guide.checked ? `Last checked ${longDate(guide.checked.date)}, on ${guide.checked.software}. ` : ''}
          We’ll never ask for a password, or for control of your screen.
        </Txt>
      }
    />
  );
};

export const Lessons = () => {
  const done = useApp((state) => state.lessonsDone);
  const list = LESSONS.filter((lesson) => canShow(lesson));
  return (
    <Screen
      back="Back to Tech help"
      title="AI explained"
      speak={['Five short lessons, read to you.', ...list.map((lesson) => lesson.title)]}
      waiting
    >
      <Txt>Short lessons, read to you. Each one ends with something to try.</Txt>
      <View>
        {list.map((lesson) => (
          <Row
            key={lesson.id}
            title={lesson.title}
            note={done[lesson.id] ? 'Done' : undefined}
            onPress={() => go('Lesson', { id: lesson.id })}
          />
        ))}
      </View>
    </Screen>
  );
};

export const LessonScreen = ({ id }: { id: string }) => {
  const [practising, setPractising] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);
  const lesson = lessonById(id);
  if (!lesson || !canShow(lesson)) return null;

  if (!practising)
    return (
      <Steps
        title={lesson.title}
        steps={lesson.steps.map((text) => ({ text }))}
        backLabel="Back"
        doneLabel="Have a go"
        onDone={() => setPractising(true)}
        above={<Draft item={lesson} by="an editor" />}
      />
    );

  const { question, choices } = lesson.practice;
  const picked = chosen === null ? null : choices[chosen]!;
  return (
    <Screen
      back="Back"
      onBack={() => {
        setPractising(false);
        setChosen(null);
      }}
      title="Have a go"
      speak={picked ? [picked.reply] : [question, ...choices.map((choice) => choice.text)]}
      page={`practice${chosen}`}
      aloud
      waiting={!picked}
    >
      <Txt kind="big">{question}</Txt>
      {picked ? (
        <>
          <Txt kind="strong">You said: {picked.text}</Txt>
          <Txt kind="big">{picked.reply}</Txt>
          <Button
            label="Finish"
            onPress={() => {
              finishLesson(id);
              back();
            }}
          />
          {picked.right ? null : <Button kind="secondary" label="Try again" onPress={() => setChosen(null)} />}
        </>
      ) : (
        choices.map((choice, i) => (
          <Button key={choice.text} kind="secondary" label={choice.text} onPress={() => setChosen(i)} />
        ))
      )}
    </Screen>
  );
};

const styles = StyleSheet.create({
  other: { gap: 12, backgroundColor: colour.bar, borderRadius: RADIUS, padding: 16 },
  draft: { backgroundColor: colour.bar, borderRadius: RADIUS, paddingVertical: 8, paddingHorizontal: 12 },
});
