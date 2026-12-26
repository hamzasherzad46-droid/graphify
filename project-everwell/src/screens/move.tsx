import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { isOn, PREVIEW } from '../config';
import { type Level, LEVEL_NAMES, type Move } from '../content/moves';
import { pageById } from '../content/pages';
import { type Area, areaById, AREAS, routineById } from '../content/routines';
import { checkFor, OUTCOMES, READY_LIST, STOP_LINE } from '../content/safety';
import { canShow } from '../content/signoff';
import { call, contactLabel } from '../lib/call';
import { back, go, openTab, swap } from '../nav/nav';
import { startRoutine } from '../nav/start';
import { useScreenOn } from '../lib/screenOn';
import { atTop, buildSession, isResting, minutesFor, shouldSeeGp } from '../rules/movement';
import { routinesOn } from '../rules/plan';
import { activeDays, weekSoFar } from '../rules/week';
import { logSession, reviewSession } from '../state/actions';
import { getState, setState, useApp } from '../state/store';
import type { Feel, NextTime } from '../state/types';
import { Draft, Lines, Sources } from '../ui/bits';
import { Icon } from '../ui/icon';
import { Photo, PhotoNeeded } from '../ui/photo';
import { Button, Choice, LinkButton, Press, Row, Tick } from '../ui/press';
import { Screen } from '../ui/screen';
import { Txt } from '../ui/text';
import { colour, FIELD, MARGIN, RADIUS, WIDTH } from '../ui/theme';

const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** This week at a glance. A ticked day had a finished session. Nothing is lost by missing one. */
const WeekStrip = () => {
  const sessions = useApp((state) => state.sessions);
  const now = new Date();
  const days = activeDays(sessions, now);
  const today = (now.getDay() + 6) % 7;
  const done = days.filter(Boolean).length;
  const words = done === 0 ? 'No sessions yet this week' : `${done} ${done === 1 ? 'day' : 'days'} done this week`;
  return (
    <Press onPress={() => go('Week')} style={({ pressed }) => [styles.week, pressed && styles.weekPressed]}>
      <View style={styles.days} aria-hidden importantForAccessibility="no-hide-descendants">
        {days.map((active, day) => (
          <View key={day} style={styles.day}>
            <Txt capped kind={day === today ? 'tabOn' : 'tab'}>
              {DAYS[day]}
            </Txt>
            <View style={[styles.dot, active && styles.dotDone, day === today && !active && styles.dotToday]}>
              {active ? <Tick ink={colour.onMain} /> : null}
            </View>
          </View>
        ))}
      </View>
      <View style={styles.weekWords}>
        <Txt kind="strong" style={styles.grow}>
          {words}
        </Txt>
        <Icon name="next" size={20} />
      </View>
    </Press>
  );
};

export const MoveTab = () => {
  const aches = useApp((state) => state.health.aches);
  // The ones they've told us about come first.
  const areas = [...AREAS].sort((a, b) => Number(aches.includes(b.id)) - Number(aches.includes(a.id)));
  const more = [
    { title: 'Preventing falls', about: 'Your home, your check-ups, and how to get up', open: () => go('Falls'), on: true },
    { title: 'Strong bones', about: 'Movements, meals and vitamin D', open: () => go('Bones'), on: isOn('boneHealth') },
    { title: 'Long-term pain', about: 'Pacing yourself, and a pain diary', open: () => go('Pain'), on: isOn('painDiary') },
  ].filter((row) => row.on);
  return (
    <Screen
      tab="Move"
      title="Exercise"
      speak={[
        'Where does it ache? Choose one, or press Ask and tell us.',
        areas.map((a) => a.name).join(', '),
        'Nothing aches today',
        ...more.map((row) => `${row.title}. ${row.about}`),
      ]}
      waiting
      top={<WeekStrip />}
    >
      <Photo name="walking" height={210} flush />
      <Txt kind="h1">Where does it ache?</Txt>
      <View style={styles.grid}>
        {areas.map(({ id, name }) => (
          <Press
            key={id}
            onPress={() => go('Check', { area: id })}
            style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}
          >
            <Txt kind="h3" style={styles.grow}>
              {name}
            </Txt>
            <Icon name="next" size={20} />
          </Press>
        ))}
      </View>
      <Button label="Nothing aches today" onPress={() => go('Sessions')} />
      <View>
        <Txt kind="h2" style={styles.heading}>
          More to help you move
        </Txt>
        {more.map(({ title, about, open }) => (
          <Row key={title} title={title} about={about} onPress={open} />
        ))}
      </View>
    </Screen>
  );
};

export const Sessions = () => {
  const list = routinesOn().filter((routine) => routine.area === null);
  return (
    <Screen back="Back to Exercise" title="Choose a session" speak={list.map((r) => `${r.name}. ${r.about}`)} waiting>
      {list.length === 0 ? (
        <NotReady />
      ) : (
        <View>
          {list.map((routine) => (
            <Row key={routine.id} title={routine.name} about={routine.about} onPress={() => startRoutine(routine.id)} />
          ))}
        </View>
      )}
    </Screen>
  );
};

const NOT_READY =
  'Our movements are still being checked by a physiotherapist. We’ll only show them once they’re approved.';
const WORRIED = 'If you’re worried about the pain, ask your GP or pharmacist, or call 111.';
const NotReady = () => <Txt>{NOT_READY}</Txt>;

export const Check = ({ area }: { area: Area }) => {
  const check = checkFor(area);
  const contact = useApp((state) => state.contact);
  const [at, setAt] = useState(0);
  const [stopped, setStopped] = useState(false);
  const step = check.steps[at]!;

  if (!canShow(check))
    return (
      <Screen back="Back to Exercise" title="Not ready yet" speak={[NOT_READY, WORRIED]}>
        <NotReady />
        <Txt>{WORRIED}</Txt>
      </Screen>
    );

  if (stopped) {
    const outcome = OUTCOMES[step.outcome];
    return (
      <Screen
        speak={[outcome.title, ...outcome.text]}
        page="stopped"
        aloud
        back="Back to Exercise"
        onBack={() => openTab('Move')}
      >
        <Txt kind="h1" colour={colour.red} accessibilityLiveRegion="assertive">
          {outcome.title}
        </Txt>
        {outcome.text.map((line) => (
          <Txt key={line}>{line}</Txt>
        ))}
        <Button kind="stop" label={outcome.call.label} onPress={() => call(outcome.call.number, outcome.call.number)} />
        {contact ? (
          <Button kind="secondary" label={contactLabel(contact)} onPress={() => call(contact.name, contact.phone)} />
        ) : null}
        <LinkButton label="I pressed yes by mistake" onPress={() => setStopped(false)} />
      </Screen>
    );
  }

  const next = () => {
    if (at < check.steps.length - 1) return setAt(at + 1);
    const routine = routinesOn().find((r) => r.area === area);
    if (routine) swap('Ready', { routine: routine.id });
    else swap('Page', { id: `${area.replace(/s$/, '')}-care` });
  };

  return (
    <Screen
      back="Back to Exercise"
      onBack={() => (at > 0 ? setAt(at - 1) : back())}
      title="Before we start"
      page={at}
      aloud={at > 0}
      speak={[step.question, ...step.signs]}
      waiting
    >
      <Draft item={check} by="a GP, nurse or physiotherapist" />
      <Txt kind="strong">{step.question}</Txt>
      <Lines items={step.signs} />
      <Button label="None of these" onPress={next} />
      <Button kind="warning" label="Yes, I have one of these" onPress={() => setStopped(true)} />
    </Screen>
  );
};

export const Ready = ({ routine: id }: { routine: string }) => {
  const state = useApp((s) => s);
  const routine = routineById(id);
  if (!routine) return null;
  const { moves, at } = buildSession({ ...state, routine, now: new Date() });
  const care = routine.area ? pageById(`${routine.area.replace(/s$/, '')}-care`) : undefined;
  const careRow =
    care && canShow(care) ? <Row title={care.title} onPress={() => go('Page', { id: care.id })} /> : null;

  if (shouldSeeGp(id, state.sessions) || moves.length < 3) {
    const why = shouldSeeGp(id, state.sessions)
      ? 'You’ve told us this felt worse twice running. Please talk to your GP before you do it again.'
      : !canShow(routine)
        ? NOT_READY
        : 'We’ve left out the movements that don’t suit you just now, and there aren’t enough left for a session.';
    return (
      <Screen back="Back" title={routine.name} speak={[why]}>
        <Txt>{why}</Txt>
        <Button label="Choose something else" onPress={() => swap('Sessions')} />
        {careRow}
      </Screen>
    );
  }

  const hardest = Math.max(...moves.map((move) => move.level)) as Level;
  const summary = `${moves.length} movements, about ${minutesFor(moves.length)} minutes. ${LEVEL_NAMES[hardest]}${at.gentle ? ', and gentler than usual' : ''}.`;
  const ready = routine.needs ? [...READY_LIST, routine.needs] : READY_LIST;
  const gp =
    'Speak to your GP first if you haven’t exercised for some time, or you have a medical condition.';
  const sore = 'Your joints may hurt a little more when you first start. Regular practice is what pays off.';
  return (
    <Screen
      back="Back"
      title={routine.name}
      speak={[
        summary,
        !state.gpNoticeSeen && gp,
        'Check you have',
        ...ready,
        routine.area ? sore : null,
        STOP_LINE,
      ]}
    >
      <Draft item={routine} by="a physiotherapist" />
      <Txt>{summary}</Txt>
      {state.gpNoticeSeen ? null : <Txt kind="strong">{gp}</Txt>}
      <Txt kind="h2">Check you have</Txt>
      <Lines items={ready} />
      {routine.area ? <Txt>{sore}</Txt> : null}
      <Txt kind="meta">{STOP_LINE}</Txt>
      <Button
        label="I’m ready"
        onPress={() => {
          setState({ gpNoticeSeen: true });
          swap('Session', { routine: id });
        }}
      />
      {careRow}
    </Screen>
  );
};

export const Session = ({ routine: id }: { routine: string }) => {
  useScreenOn();
  // Chosen once, so nothing changes part-way through.
  const [{ moves, at: progress }] = useState(() =>
    buildSession({ ...getState(), routine: routineById(id)!, now: new Date() }),
  );
  const speakSteps = useApp((state) => state.speakSteps);
  const [at, setAt] = useState(0);
  const [stopped, setStopped] = useState(false);
  const routine = routineById(id)!;
  const move = moves[at]!;
  const amount = progress.gentle ? move.amount.gentle : move.amount.usual;
  const pause = routine.pause && at > 0 ? 'Rest for a moment first. Take two slow breaths.' : null;

  const finish = (finished: boolean) => swap('Finish', { log: logSession(id, finished) });

  if (stopped)
    return (
      <Screen
        title="You’ve stopped"
        page="stopped"
        aloud
        speak={['Sit down if you need to. How are you?']}
        waiting
      >
        <Txt>Sit down if you need to. How are you?</Txt>
        <Button label="I’m all right, I’ll finish here" onPress={() => finish(false)} />
        <Button kind="secondary" label="Carry on" onPress={() => setStopped(false)} />
        <Button
          kind="warning"
          label="I feel dizzy or unwell"
          onPress={() => swap('Emergency', { which: 'unwell' })}
        />
        <Button kind="stop" label="I have chest pain" onPress={() => swap('Emergency', { which: 'medical' })} />
      </Screen>
    );

  return (
    <Screen
      page={at}
      aloud={speakSteps}
      speak={[pause, move.name, move.text, amount, at === 0 && STOP_LINE]}
      header={
        <View style={styles.header}>
          <View style={styles.grow}>
            <Txt kind="strong">{routine.name}</Txt>
            <Txt kind="meta">
              Step {at + 1} of {moves.length}
            </Txt>
          </View>
          <Button kind="warning" label="Stop" onPress={() => setStopped(true)} style={styles.stop} />
        </View>
      }
    >
      {move.photo ? (
        <Photo name={move.photo} height={260} />
      ) : PREVIEW ? (
        <PhotoNeeded of={`“${move.name}”, shown by an older person`} />
      ) : null}
      {pause ? <Txt kind="strong">{pause}</Txt> : null}
      <Txt kind="h1">{move.name}</Txt>
      <Txt kind="big">{move.text}</Txt>
      <Txt kind="strong">{amount}</Txt>
      <View style={styles.stopLine}>
        <Txt kind="meta">{STOP_LINE}</Txt>
      </View>
      <View style={styles.buttons}>
        <Button kind="secondary" label="Back" onPress={() => (at > 0 ? setAt(at - 1) : setStopped(true))} style={styles.small} />
        <Button
          label={at === moves.length - 1 ? 'Finish' : 'Next step'}
          onPress={() => (at === moves.length - 1 ? finish(true) : setAt(at + 1))}
          style={styles.grow}
        />
      </View>
    </Screen>
  );
};

const FEELS: readonly { id: Feel; label: string }[] = [
  { id: 'better', label: 'Better' },
  { id: 'same', label: 'About the same' },
  { id: 'worse', label: 'Worse' },
];
const NEXTS: readonly { id: NextTime; label: string }[] = [
  { id: 'easier', label: 'Easier' },
  { id: 'same', label: 'The same' },
  { id: 'harder', label: 'Harder' },
];

export const Finish = ({ log }: { log: string }) => {
  const [session] = useState(() => getState().sessions.find((s) => s.id === log)!);
  const routine = routineById(session.routine)!;
  const [moves] = useState<Move[]>(() => buildSession({ ...getState(), routine, now: new Date() }).moves);
  const [stage, setStage] = useState<'feel' | 'hurt' | 'next' | 'done'>('feel');
  const [feel, setFeel] = useState<Feel>('same');
  const [hurt, setHurt] = useState<string[]>([]);
  const [result, setResult] = useState<string[]>([]);

  if (stage === 'feel')
    return (
      <Screen
        title={session.finished ? 'That’s the end. How do you feel now?' : 'How do you feel now?'}
        speak={FEELS.map((f) => f.label)}
        page={stage}
        aloud
        waiting
      >
        {FEELS.map(({ id, label }) => (
          <Button
            key={id}
            kind="secondary"
            label={label}
            onPress={() => {
              setFeel(id);
              setStage('hurt');
            }}
          />
        ))}
      </Screen>
    );

  if (stage === 'hurt')
    return (
      <Screen
        back="Back"
        onBack={() => setStage('feel')}
        title="Did any of them hurt?"
        speak={['Choose any that did. We’ll leave them out for two weeks.', ...moves.map((m) => m.name)]}
        page={stage}
        aloud
        waiting
      >
        <Txt>Choose any that did. We’ll leave them out for two weeks.</Txt>
        <View style={styles.list}>
          {moves.map(({ id, name }) => (
            <Choice
              key={id}
              many
              label={name}
              chosen={hurt.includes(id)}
              onPress={() => setHurt(hurt.includes(id) ? hurt.filter((h) => h !== id) : [...hurt, id])}
            />
          ))}
        </View>
        <Button label={hurt.length > 0 ? 'Next' : 'None of them hurt'} onPress={() => setStage('next')} />
      </Screen>
    );

  if (stage === 'next') {
    const choose = (next: NextTime) => {
      const before = getState();
      const top = atTop(
        before.progress[session.routine] ?? { level: session.level, gentle: false },
        before.health,
      );
      reviewSession(log, feel, moves.filter((move) => hurt.includes(move.id)), next);
      const after = getState();
      setResult([
        next === 'easier'
          ? 'Next time will be a little easier.'
          : next === 'same'
            ? 'We’ll keep it the same next time.'
            : feel === 'worse'
              ? 'As you felt worse, we’ll keep it the same next time.'
              : top
                ? 'This is the hardest level that suits your answers, so we’ll keep it here.'
                : 'Next time will be a little harder.',
        ...(hurt.length > 0 ? ['We’ll leave out what hurt for two weeks. If a pain doesn’t go, see your GP.'] : []),
        ...(shouldSeeGp(session.routine, after.sessions)
          ? ['This has felt worse twice running. Please talk to your GP before you do it again.']
          : []),
      ]);
      setStage('done');
    };
    return (
      <Screen
        back="Back"
        onBack={() => setStage('hurt')}
        title="Easier, the same or harder next time?"
        speak={[]}
        page={stage}
        aloud
        waiting
      >
        {NEXTS.map(({ id, label }) => (
          <Button key={id} kind="secondary" label={label} onPress={() => choose(id)} />
        ))}
      </Screen>
    );
  }

  const week = weekSoFar(getState().sessions, new Date());
  const days =
    week.active > 0 ? `You’ve done a session on ${week.active} ${week.active === 1 ? 'day' : 'days'} this week.` : null;
  return (
    <Screen title="Thank you" speak={[...result, days]} page={stage} aloud>
      {result.map((line) => (
        <Txt key={line}>{line}</Txt>
      ))}
      {days ? <Txt>{days}</Txt> : null}
      <Button label="Back to Today" onPress={() => openTab('Today')} />
    </Screen>
  );
};

export const WeekScreen = () => {
  const sessions = useApp((state) => state.sessions);
  const resting = useApp((state) => state.resting);
  const now = new Date();
  const week = weekSoFar(sessions, now);
  const aim = (days: number) => (days >= 2 ? `${days} days. Done` : `${days} of 2 days`);
  const rested = Object.keys(resting).filter((id) => isResting(id, resting, now)).length;
  const rows: [string, string][] = [
    ['Days with a session', String(week.active)],
    ['Strength', aim(week.strength)],
    ['Balance', aim(week.balance)],
    ['Flexibility', aim(week.flexibility)],
  ];
  const about = 'The aim is to move a little every day, and to work on each of these on two days a week.';
  const page = pageById('weekly-aim')!;
  return (
    <Screen back="Back to Exercise" title="Your week so far" speak={[about, ...rows.map((r) => r.join(', '))]}>
      <Txt>{about}</Txt>
      <View>
        {rows.map(([title, note]) => (
          <Row key={title} title={title} note={note} />
        ))}
      </View>
      {rested > 0 ? (
        <Txt>
          We’re resting {rested === 1 ? 'one movement' : `${rested} movements`} that hurt.{' '}
          {rested === 1 ? 'It comes' : 'They come'} back by {rested === 1 ? 'itself' : 'themselves'} after two weeks.
        </Txt>
      ) : null}
      <Txt kind="meta">A new week starts on Monday. There’s nothing to lose if you miss a day.</Txt>
      {canShow(page) ? (
        <>
          <Row title={page.title} onPress={() => go('Page', { id: page.id })} />
          <Sources ids={page.sources} item={page} />
        </>
      ) : null}
    </Screen>
  );
};

export const areaName = (area: Area): string => areaById(area).name;

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: {
    flexBasis: '45%',
    flexGrow: 1,
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: RADIUS,
    backgroundColor: colour.bar,
  },
  tilePressed: { backgroundColor: FIELD.Move.paper },
  week: { backgroundColor: colour.page, borderRadius: RADIUS + 6, padding: 16, gap: 12 },
  weekPressed: { backgroundColor: colour.bar },
  weekWords: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  days: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { alignItems: 'center', gap: 6 },
  dot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: colour.rule,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotDone: { backgroundColor: colour.text, borderColor: colour.text },
  dotToday: { borderColor: colour.text, borderWidth: 3 },
  heading: { paddingBottom: 10, paddingTop: 8 },
  grow: { flex: 1 },
  list: { gap: 12 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: MARGIN,
    paddingVertical: 12,
    width: '100%',
    maxWidth: WIDTH,
    alignSelf: 'center',
  },
  stop: { minWidth: 96, minHeight: 56, paddingVertical: 10 },
  stopLine: { borderTopWidth: 1, borderTopColor: colour.rule, paddingTop: 12 },
  buttons: { flexDirection: 'row', gap: 12 },
  small: { minWidth: 116 },
});
