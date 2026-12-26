import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import * as Print from 'expo-print';
import { isOn } from '../config';
import { SAFE_PHRASE_STEPS } from '../content/lessons';
import {
  CANT_GET_UP,
  CHECK_UPS,
  FALLS_CHECKS,
  GETTING_UP,
  HOME_CHECK,
  pageById,
  type StepGuide,
} from '../content/pages';
import { routineById } from '../content/routines';
import { canShow } from '../content/signoff';
import { call } from '../lib/call';
import { dayKey, longDate } from '../lib/dates';
import { back, go } from '../nav/nav';
import { startRoutine } from '../nav/start';
import { paceJob } from '../rules/pacing';
import { countPain, diaryPage, FEELINGS } from '../rules/diary';
import { addPain, removePain, setHealthConsent } from '../state/actions';
import { showDialog, showNotice } from '../state/live';
import { getState, setState, useApp } from '../state/store';
import type { PainFeeling } from '../state/types';
import { Draft, Lines, Sources, SpeakField } from '../ui/bits';
import { Button, Choice, LinkButton, Row } from '../ui/press';
import { Screen } from '../ui/screen';
import { Steps } from '../ui/steps';
import { Txt } from '../ui/text';
import { CONSENT_TEXT } from './questions';

const APPROVING = 'We’re still having this checked. We’ll only show it once it’s approved.';

/** A row that opens a page, or nothing if the page isn't approved. */
const PageRow = ({ id }: { id: string }) => {
  const page = pageById(id);
  return page && canShow(page) && (!page.feature || isOn(page.feature)) ? (
    <Row title={page.title} onPress={() => go('Page', { id })} />
  ) : null;
};

export const PageScreen = ({ id }: { id: string }) => {
  const page = pageById(id);
  if (!page || !canShow(page))
    return (
      <Screen back="Back" title="Not ready yet" speak={[APPROVING]}>
        <Txt>{APPROVING}</Txt>
      </Screen>
    );
  return (
    <Screen
      back="Back"
      title={page.title}
      speak={page.sections.flatMap((s) => [s.heading, s.text, ...(s.list ?? [])])}
    >
      <Draft item={page} by="a GP, nurse or pharmacist" />
      {page.sections.map((section, i) => (
        <View key={section.heading ?? i} style={styles.section}>
          {section.heading ? <Txt kind="h2">{section.heading}</Txt> : null}
          {section.text ? <Txt>{section.text}</Txt> : null}
          {section.list ? <Lines items={section.list} /> : null}
        </View>
      ))}
      <Sources ids={page.sources} item={page} />
    </Screen>
  );
};

export const Falls = () => {
  const steady = routineById('steady')!;
  const checks = canShow(FALLS_CHECKS);
  const after = pageById('after-a-fall')!;
  const rows = [
    canShow(GETTING_UP) && GETTING_UP.title,
    canShow(CANT_GET_UP) && CANT_GET_UP.title,
    canShow(steady) && steady.name,
    checks && 'Check your home',
    checks && 'Your check-ups',
    canShow(after) && after.title,
  ].filter((row) => row !== false);
  return (
    <Screen
      back="Back to Exercise"
      title="Preventing falls"
      speak={rows.length > 0 ? rows : [APPROVING]}
    >
      {rows.length === 0 ? <Txt>{APPROVING}</Txt> : null}
      <View>
        {canShow(GETTING_UP) ? (
          <Row title={GETTING_UP.title} about="One step at a time" onPress={() => go('Steps', { id: 'getting-up' })} />
        ) : null}
        {canShow(CANT_GET_UP) ? (
          <Row title={CANT_GET_UP.title} onPress={() => go('Steps', { id: 'cant-get-up' })} />
        ) : null}
        {canShow(steady) ? (
          <Row title={steady.name} about={steady.about} onPress={() => startRoutine('steady')} />
        ) : null}
        {checks ? (
          <>
            <Row title="Check your home" about="Room by room" onPress={() => go('HomeCheck')} />
            <Row title="Your check-ups" about="Eyes, hearing, feet and medicines" onPress={() => go('CheckUps')} />
          </>
        ) : null}
        <PageRow id="after-a-fall" />
      </View>
      <Button kind="warning" label="I’ve fallen now" onPress={() => go('Emergency', { which: 'fall' })} />
    </Screen>
  );
};

export const HomeCheck = () => {
  const done = useApp((state) => state.homeCheck);
  const [at, setAt] = useState(0);
  const room = HOME_CHECK[at];
  const todo = HOME_CHECK.flatMap((r) => r.items.filter((item) => !done[item.id]).map((item) => `${r.room}: ${item.text}`));

  if (!room)
    return (
      <Screen
        back="Back"
        onBack={() => setAt(HOME_CHECK.length - 1)}
        title={todo.length === 0 ? 'Everything is ticked' : 'Still to sort out'}
        speak={todo}
        page={at}
        aloud
      >
        {todo.length === 0 ? (
          <Txt>Look again whenever you move furniture, or if you have a trip.</Txt>
        ) : (
          <>
            <Lines items={todo} />
            <Txt>Ask someone to help with anything heavy or high up.</Txt>
          </>
        )}
        <Button label="Finish" onPress={back} />
        <Sources ids={FALLS_CHECKS.sources} item={FALLS_CHECKS} />
      </Screen>
    );

  return (
    <Screen
      back="Back"
      onBack={() => (at > 0 ? setAt(at - 1) : back())}
      title={room.room}
      speak={['Tick what’s already right.', ...room.items.map((item) => item.text)]}
      page={at}
      aloud={at > 0}
      waiting
    >
      <Txt kind="meta">
        Room {at + 1} of {HOME_CHECK.length}
      </Txt>
      <Draft item={FALLS_CHECKS} by="a physiotherapist" />
      <Txt>Tick what’s already right.</Txt>
      <View style={styles.list}>
        {room.items.map((item) => (
          <Choice
            key={item.id}
            many
            label={item.text}
            chosen={Boolean(done[item.id])}
            onPress={() => setState({ homeCheck: { ...done, [item.id]: !done[item.id] } })}
          />
        ))}
      </View>
      <Button label={at === HOME_CHECK.length - 1 ? 'See what’s left' : 'Next room'} onPress={() => setAt(at + 1)} />
    </Screen>
  );
};

export const CheckUps = () => {
  const checkUps = useApp((state) => state.checkUps);
  const intro = 'Keeping up with these can help you stay steady. Press one when you’ve had it, and we’ll note the date.';
  return (
    <Screen back="Back" title="Your check-ups" speak={[intro, ...CHECK_UPS.flatMap((c) => [c.name, c.why])]}>
      <Draft item={FALLS_CHECKS} by="a GP, nurse or pharmacist" />
      <Txt>{intro}</Txt>
      {CHECK_UPS.map(({ id, name, why }) => {
        const at = checkUps[id];
        return (
          <View key={id} style={styles.section}>
            <Txt kind="h2">{name}</Txt>
            <Txt>{why}</Txt>
            {at ? <Txt kind="strong">Done {longDate(at)}</Txt> : null}
            <Button
              kind="secondary"
              label={at ? 'I’ve had another' : 'I’ve had this'}
              onPress={() => {
                setState({ checkUps: { ...checkUps, [id]: new Date().toISOString() } });
                showNotice(`${name} noted for today`);
              }}
            />
            {at ? (
              <LinkButton
                label="Take the date off"
                onPress={() => {
                  const { [id]: _, ...rest } = checkUps;
                  setState({ checkUps: rest });
                }}
              />
            ) : null}
          </View>
        );
      })}
      <Sources ids={FALLS_CHECKS.sources} item={FALLS_CHECKS} />
    </Screen>
  );
};

const GUIDE_STEPS: Record<string, StepGuide> = { 'getting-up': GETTING_UP, 'cant-get-up': CANT_GET_UP };

export const StepsScreen = ({ id }: { id: 'getting-up' | 'cant-get-up' | 'safe-phrase' }) => {
  const guide = GUIDE_STEPS[id];
  if (!guide)
    return (
      <Steps
        title="A safe phrase for your family"
        steps={SAFE_PHRASE_STEPS.map((text) => ({ text }))}
        onDone={back}
        backLabel="Leave this"
      />
    );
  return (
    <Steps
      title={guide.title}
      steps={guide.steps}
      onDone={back}
      above={<Draft item={guide} by="a physiotherapist" />}
      below={
        <>
          <Button kind="stop" label="Call 999" onPress={() => call('999', '999')} />
          <Sources ids={guide.sources} item={guide} />
        </>
      }
    />
  );
};

export const Bones = () => {
  const bones = routineById('bones')!;
  return (
    <Screen
      back="Back to Exercise"
      title="Strong bones"
      speak={[bones.name, 'Food for strong bones', 'Vitamin D in winter', 'Moving safely with osteoporosis']}
    >
      <View>
        {canShow(bones) ? (
          <Row title={bones.name} about={bones.about} onPress={() => startRoutine('bones')} />
        ) : null}
        <PageRow id="bone-food" />
        <PageRow id="vitamin-d" />
        <PageRow id="osteoporosis" />
      </View>
    </Screen>
  );
};

export const Pain = () => (
  <Screen
    back="Back to Exercise"
    title="Long-term pain"
    speak={['Pace a job', 'Pain diary', 'Living with long-term pain', 'Joints may be sore at first']}
  >
    <View>
      <Row title="Pace a job" about="Split it into parts, with rests" onPress={() => go('Pacing')} />
      <Row title="Pain diary" about="One press a day, to show your GP" onPress={() => go('Diary')} />
      <PageRow id="living-with-pain" />
      <PageRow id="sore-at-first" />
    </View>
  </Screen>
);

const JOBS = [15, 30, 45, 60, 90, 120];
const ACHES_AFTER = [10, 15, 20, 30, 45, 60];

export const Pacing = () => {
  const [job, setJob] = useState<number | null>(null);
  const [hurts, setHurts] = useState<number | null>(null);
  const page = pageById('living-with-pain')!;

  if (!job || !hurts) {
    const title = job ? 'How soon does it usually start to hurt?' : 'How long will the job take?';
    return (
      <Screen
        back={job ? 'Back' : 'Back to Long-term pain'}
        onBack={() => (job ? setJob(null) : back())}
        title={title}
        speak={['Choose the nearest']}
        page={title}
        aloud={job !== null}
        waiting
      >
        <Txt>Choose the nearest.</Txt>
        <View style={styles.grid}>
          {(job ? ACHES_AFTER : JOBS).map((minutes) => (
            <Button
              key={minutes}
              kind="secondary"
              label={`${minutes} min`}
              onPress={() => (job ? setHurts(minutes) : setJob(minutes))}
              style={styles.half}
            />
          ))}
        </View>
      </Screen>
    );
  }

  const parts = paceJob(job, hurts);
  const lines = parts.map((part, i) =>
    part.rest > 0
      ? `Part ${i + 1}: ${part.work} minutes, then rest for ${part.rest}`
      : `Part ${i + 1}: ${part.work} minutes, then you’re done`,
  );
  return (
    <Screen
      back="Start again"
      onBack={() => {
        setJob(null);
        setHurts(null);
      }}
      title={parts.length === 1 ? 'You can do it in one go' : `Do it in ${parts.length} parts`}
      speak={[...lines, 'Rest even if you feel fine']}
      page="result"
      aloud
    >
      <Draft item={page} by="a physiotherapist" />
      <Lines items={lines} />
      <Txt>Rest even if you feel fine. Stop sooner if it starts to hurt.</Txt>
      <Button label="Finish" onPress={back} />
      <Sources ids={page.sources} item={page} />
    </Screen>
  );
};

export const Diary = () => {
  const consent = useApp((state) => state.healthConsent);
  const pain = useApp((state) => state.pain);
  const name = useApp((state) => state.name);
  const [feeling, setFeeling] = useState<PainFeeling | null>(null);
  const [note, setNote] = useState('');

  if (consent !== true)
    return (
      <Screen
        back="Back to Long-term pain"
        title="May we keep your diary?"
        speak={CONSENT_TEXT.slice(1)}
        waiting
      >
        <Txt>A pain diary is health information, so we need you to say yes first.</Txt>
        {CONSENT_TEXT.slice(1).map((line) => (
          <Txt key={line}>{line}</Txt>
        ))}
        <Button label="Yes, keep it on this phone" onPress={() => setHealthConsent(true)} />
        <Button kind="secondary" label="No, thank you" onPress={back} />
      </Screen>
    );

  if (feeling) {
    const chosen = FEELINGS.find((f) => f.id === feeling)!;
    return (
      <Screen
        back="Back"
        onBack={() => setFeeling(null)}
        title={`${chosen.name} today`}
        speak={['Add a few words if you’d like to, or save it as it is.']}
        page="note"
        waiting
      >
        <Txt>Add a few words if you’d like to, or save it as it is.</Txt>
        <SpeakField label="Your words" value={note} onChange={setNote} multiline />
        <Button
          label="Save"
          onPress={() => {
            addPain(feeling, note);
            setFeeling(null);
            setNote('');
            showNotice('Saved in your diary');
          }}
        />
      </Screen>
    );
  }

  const print = async () => {
    try {
      if (Platform.OS === 'web') throw new Error('No printing here');
      await Print.printAsync({ html: diaryPage(getState().pain, name, new Date()) });
    } catch {
      showDialog({
        title: 'We couldn’t open the printer',
        text: 'Show your GP this screen instead. It has the same entries.',
        actions: [{ label: 'Close' }],
      });
    }
  };

  const counts = countPain(pain, new Date());
  const newest = [...pain].reverse();
  const today = pain.some((entry) => dayKey(entry.at) === dayKey());
  return (
    <Screen
      back="Back to Long-term pain"
      title="How is your pain today?"
      speak={[...FEELINGS.map((f) => f.name), ...counts.map(([label, n]) => `${label}: ${n}`)]}
      waiting
    >
      {today ? <Txt>You’ve already added today. You can add another.</Txt> : null}
      <View style={styles.grid}>
        {FEELINGS.map(({ id, name: label }) => (
          <Button key={id} kind="secondary" label={label} onPress={() => setFeeling(id)} style={styles.half} />
        ))}
      </View>
      {pain.length > 0 ? (
        <>
          <Txt kind="h2">In the last 28 days</Txt>
          <View>
            {counts.map(([label, n]) => (
              <Row key={label} title={label} note={n === 1 ? '1 time' : `${n} times`} />
            ))}
          </View>
          <Button label="Print a page for my GP" onPress={print} />
          <Txt kind="h2">Everything you’ve added</Txt>
          {newest.map((entry) => (
            <View key={entry.id} style={styles.entry}>
              <Txt kind="strong">{FEELINGS.find((f) => f.id === entry.feeling)!.name}</Txt>
              <Txt kind="meta">{longDate(entry.at)}</Txt>
              {entry.note ? <Txt>{entry.note}</Txt> : null}
              <LinkButton label="Delete" onPress={() => removePain(entry.id)} />
            </View>
          ))}
        </>
      ) : null}
    </Screen>
  );
};

const styles = StyleSheet.create({
  section: { gap: 8 },
  list: { gap: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  half: { flexBasis: '45%', flexGrow: 1 },
  entry: { gap: 2 },
});
