import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { isOn } from '../config';
import { mayRemind } from '../lib/alarms';
import { addDays, dayKey, daysBetween, longDate, weekdayName } from '../lib/dates';
import { newId } from '../lib/id';
import { keepPhoto, type PhotoProblem, type Taken, takePhoto } from '../lib/photos';
import { useNow } from '../lib/useNow';
import { back, go, openTab } from '../nav/nav';
import { bestNote, keywords, searchNotes, tidyNote, tidyTask } from '../rules/notes';
import { PEOPLE_FOR_QUIZ } from '../rules/plan';
import { canQuiz } from '../rules/quiz';
import {
  dayWords,
  goodTime,
  hasGone,
  isDone,
  moment,
  moveTime,
  promise,
  readReminder,
  sortReminders,
  timeWords,
  whenWords,
} from '../rules/reminders';
import { findSecret, whyNot } from '../rules/secrets';
import { addNote, changeNote, removeNote, removePerson, savePerson, tickNote } from '../state/actions';
import { showDialog, showNotice } from '../state/live';
import { getState, useApp } from '../state/store';
import type { Note, Person, When } from '../state/types';
import { Field, SpeakField } from '../ui/bits';
import { Card } from '../ui/card';
import { Icon } from '../ui/icon';
import { OwnPhoto, RoundPhoto } from '../ui/photo';
import { Button, Chip, LinkButton, Press, Rows, Tick } from '../ui/press';
import { Screen } from '../ui/screen';
import { Txt } from '../ui/text';
import { colour, RADIUS_SMALL } from '../ui/theme';

export const PHOTO_PROBLEMS: Record<PhotoProblem, string> = {
  'camera-off': 'The camera is switched off for Everwell. You can turn it on in your phone’s Settings.',
  'photos-off': 'Everwell can’t see your photos. You can allow it in your phone’s Settings.',
  failed: 'We couldn’t open that photo. Please try another one.',
};

/** Two plain buttons for adding a picture, and one to take it off again. */
const PhotoPicker = ({
  photo,
  onChange,
  label,
}: {
  photo: string | undefined;
  onChange: (photo: string | undefined) => void;
  label: string;
}) => {
  const add = async (from: 'camera' | 'library') => {
    const taken = await takePhoto(from, 900);
    if (typeof taken === 'string') showDialog({ title: 'No photo', text: PHOTO_PROBLEMS[taken], actions: [{ label: 'Close' }] });
    else if (taken) onChange(keepPhoto(taken as Taken));
  };
  if (photo)
    return (
      <View style={styles.list}>
        <OwnPhoto kept={photo} label={label} />
        <LinkButton label="Take this photo off" onPress={() => onChange(undefined)} />
      </View>
    );
  return (
    <View style={styles.pair}>
      <Button kind="secondary" label="Take a photo" onPress={() => add('camera')} style={styles.half} />
      <Button kind="secondary" label="Choose a photo" onPress={() => add('library')} style={styles.half} />
    </View>
  );
};

/** Press the circle to tick it off, or the words to change it. */
export const ReminderRow = ({ note, now }: { note: Note; now: Date }) => {
  const done = isDone(note, now);
  const late = !done && note.when && !note.when.repeat && note.when.day < dayKey(now);
  return (
    <View style={styles.row}>
      {note.when ? (
        <Press
          onPress={() => tickNote(note.id)}
          accessibilityRole="checkbox"
          accessibilityLabel={`Done: ${note.text}`}
          accessibilityState={{ checked: done }}
          aria-checked={done}
          style={styles.tick}
        >
          <Tick on={done} />
        </Press>
      ) : null}
      <Press
        onPress={() => go('NoteEdit', { id: note.id })}
        style={({ pressed }) => [styles.words, !note.when && styles.alone, pressed && styles.pressed]}
      >
        <View style={styles.grow}>
          <Txt kind="strong" colour={done ? colour.quiet : colour.text}>
            {note.text}
          </Txt>
          {note.when ? (
            <Txt kind="meta">
              {done ? 'Done' : late ? `From ${dayWords(note.when.day, now).replace(/^Yest/, 'yest')}` : whenWords(note.when, now)}
            </Txt>
          ) : null}
        </View>
        <Icon name="next" size={18} ink={colour.quiet} />
      </Press>
    </View>
  );
};

const Group = ({ title, notes, now, most }: { title: string; notes: Note[]; now: Date; most?: number }) =>
  notes.length === 0 ? null : (
    <Rows>
      <Txt kind="h2" style={styles.heading}>
        {title}
      </Txt>
      {notes.slice(0, most).map((note) => (
        <ReminderRow key={note.id} note={note} now={now} />
      ))}
    </Rows>
  );

const FEW = 3;
const sayAll = (notes: Note[], now: Date): string[] =>
  notes.map((note) => (note.when ? `${note.text}, ${isDone(note, now) ? 'done' : whenWords(note.when, now)}` : note.text));

export const RemindersTab = () => {
  const notes = useApp((state) => state.notes);
  const people = useApp((state) => state.people);
  const now = useNow('minute');
  const { today, soon, know } = sortReminders(notes, now);
  const faces = people.filter((person) => person.photo).slice(0, 3);
  // Counts the finished ones too, so nothing they've saved is ever out of reach.
  const more = notes.length > today.length + Math.min(soon.length, FEW) + Math.min(know.length, FEW);
  return (
    <Screen
      title="Reminders"
      speak={[
        notes.length === 0 && EMPTY,
        today.length > 0 && 'Today',
        ...sayAll(today, now),
        soon.length > 0 && 'Coming up',
        ...sayAll(soon.slice(0, FEW), now),
        know.length > 0 && 'Good to know',
        ...sayAll(know.slice(0, FEW), now),
        isOn('namesFaces') && 'People',
      ]}
    >
      <Button icon="plus" label="Add a reminder" onPress={() => go('Remember')} />
      {notes.length === 0 ? <Txt>{EMPTY}</Txt> : null}
      <Group title="Today" notes={today} now={now} />
      <Group title="Coming up" notes={soon} now={now} most={FEW} />
      <Group title="Good to know" notes={know} now={now} most={FEW} />
      {more ? <LinkButton label="See them all" onPress={() => go('Notes')} /> : null}
      {isOn('namesFaces') ? (
        <Rows>
          <Txt kind="h2" style={styles.heading}>
            People
          </Txt>
          <Press onPress={() => go('People')} style={({ pressed }) => [styles.people, pressed && styles.pressed]}>
            {faces.map((person) => (
              <Face key={person.id} person={person} />
            ))}
            <View style={styles.everyone}>
              <Txt kind="strong">{people.length > 0 ? 'See everyone' : 'Add someone, with their photo'}</Txt>
              <Icon name="next" size={18} ink={colour.quiet} />
            </View>
          </Press>
        </Rows>
      ) : null}
    </Screen>
  );
};

const EMPTY = 'Nothing yet. You could add a birthday, or who has your spare key.';

const Face = ({ person }: { person: Person }) => (
  <View style={styles.person}>
    <RoundPhoto kept={person.photo!} label="" size={76} />
    <Txt kind="meta" colour={colour.text} centre>
      {person.name}
    </Txt>
  </View>
);

type Day = 'today' | 'tomorrow' | 'pick' | 'daily' | 'weekly' | 'none';
const DAYS: readonly { id: Day; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'tomorrow', label: 'Tomorrow' },
  { id: 'pick', label: 'Another day' },
  { id: 'daily', label: 'Every day' },
  { id: 'weekly', label: 'Every week' },
  { id: 'none', label: 'No date' },
];

const kindOf = (when: When | undefined, now: Date): Day => {
  if (!when) return 'none';
  if (when.repeat) return when.repeat === 'day' ? 'daily' : 'weekly';
  const away = daysBetween(now, moment(when.day, '12:00'));
  return away === 0 ? 'today' : away === 1 ? 'tomorrow' : 'pick';
};

/** Two large buttons either side of what they change. */
const Stepper = ({ value, less, more, onLess, onMore }: { value: string; less: string; more: string; onLess: () => void; onMore: () => void }) => (
  <Card style={styles.stepper}>
    <Txt kind="h2" centre accessibilityLiveRegion="polite">
      {value}
    </Txt>
    <View style={styles.pair}>
      <Button kind="secondary" label="Earlier" said={less} onPress={onLess} style={styles.half} />
      <Button kind="secondary" label="Later" said={more} onPress={onMore} style={styles.half} />
    </View>
  </Card>
);

const WhenPicker = ({ when, onChange, now }: { when: When | undefined; onChange: (when: When | undefined) => void; now: Date }) => {
  const [kind, setKind] = useState<Day>(() => kindOf(when, now));
  const today = dayKey(now);
  const choose = (next: Day) => {
    setKind(next);
    if (next === 'none') return onChange(undefined);
    const day =
      next === 'today' || next === 'daily'
        ? today
        : next === 'tomorrow'
          ? dayKey(addDays(now, 1))
          : when && when.day > today
            ? when.day
            : dayKey(addDays(now, next === 'pick' ? 2 : 1));
    // A time they've already chosen stays, unless it has gone by.
    const repeats = next === 'daily' || next === 'weekly';
    const time = when && (repeats || moment(day, when.time) > now) ? when.time : goodTime(repeats ? '' : day, now);
    onChange({ day, time, repeat: next === 'daily' ? 'day' : next === 'weekly' ? 'week' : undefined });
  };
  const step = (by: number) => {
    let day = dayKey(addDays(moment(when!.day, '12:00'), by));
    // A weekly one goes round the seven days. Any other can go as far ahead as they like.
    if (kind === 'weekly') day = dayKey(addDays(now, (((daysBetween(now, moment(day, '12:00')) % 7) + 7) % 7)));
    if (day >= today) onChange({ ...when!, day });
  };
  return (
    <>
      <View style={styles.pair} role="radiogroup">
        {DAYS.map(({ id, label }) => (
          <Chip key={id} label={label} chosen={kind === id} onPress={() => choose(id)} style={styles.half} />
        ))}
      </View>
      {when && (kind === 'pick' || kind === 'weekly') ? (
        <Stepper
          value={kind === 'weekly' ? `Every ${weekdayName(moment(when.day, '12:00'))}` : longDate(moment(when.day, '12:00'), now)}
          less="Earlier day"
          more="Later day"
          onLess={() => step(-1)}
          onMore={() => step(1)}
        />
      ) : null}
      {when ? (
        <Stepper
          value={timeWords(when.time)}
          less="Earlier time"
          more="Later time"
          onLess={() => onChange({ ...when, time: moveTime(when.time, -1) })}
          onMore={() => onChange({ ...when, time: moveTime(when.time, 1) })}
        />
      ) : null}
    </>
  );
};

const KEEP = 'No alarm. We’ll keep it, and you can ask us any time.';
const GONE = 'That time has gone. Choose a later one.';

/** Saves it, then checks the phone will let us show it. */
const afterSaving = async (when: When | undefined, now: Date): Promise<void> => {
  showNotice('Saved');
  if (when && !(await mayRemind())) {
    showDialog({
      title: 'We can’t remind you yet',
      text: 'Notifications are switched off for Everwell. Turn them on in your phone’s Settings. Until then, your reminders are on the Today page.',
      actions: [{ label: 'Close' }],
    });
  }
};

/** Say or type it, choose when, and read it back before saving. */
export const Remember = ({ text = '', day, time, repeat }: Partial<When> & { text?: string }) => {
  const now = useNow('minute');
  const [words, setWords] = useState(text);
  const [choosing, setChoosing] = useState(text !== '');
  const [when, setWhen] = useState<When | undefined>(() =>
    day && time ? { day, time, repeat } : text ? undefined : { day: dayKey(addDays(now, 1)), time: '09:00' },
  );
  const secret = findSecret(words);

  if (choosing && secret)
    return (
      <Screen
        back="Back"
        onBack={() => setChoosing(false)}
        title="We won’t keep that"
        speak={[whyNot(secret)]}
        page="secret"
        aloud
      >
        <Txt>{whyNot(secret)}</Txt>
        <Button
          label="Start again"
          onPress={() => {
            setWords('');
            setChoosing(false);
          }}
        />
      </Screen>
    );

  if (choosing) {
    const gone = when !== undefined && hasGone(when, now);
    const said = !when ? KEEP : gone ? GONE : promise(when, now);
    return (
      <Screen
        back="Back"
        onBack={() => setChoosing(false)}
        title="When?"
        speak={[words, said]}
        page="when"
        waiting
      >
        <Txt kind="big">“{when ? tidyTask(words) : tidyNote(words)}”</Txt>
        <WhenPicker when={when} onChange={setWhen} now={now} />
        <Txt kind="strong" accessibilityLiveRegion="polite">
          {said}
        </Txt>
        <Button
          label="Save"
          disabled={gone}
          onPress={() => {
            addNote(words, when);
            openTab('Reminders');
            void afterSaving(when, now);
          }}
        />
      </Screen>
    );
  }

  const next = () => {
    if (words.trim().length < 3) return showNotice('Say or type something first.');
    // "Ring the surgery tomorrow at 9" fills in the next page as well.
    const heard = readReminder(/^remind me/i.test(words.trim()) ? words : `Remind me to ${words}`, now);
    if (heard?.when) {
      setWords(heard.text);
      setWhen(heard.when);
    }
    setChoosing(true);
  };
  return (
    <Screen
      back="Back"
      title="What’s the reminder?"
      speak={['For example, ring the surgery tomorrow at 9.', NO_SECRETS]}
      page="write"
      waiting
    >
      <SpeakField label="Say it or type it" value={words} onChange={setWords} multiline placeholder="Ring the surgery tomorrow at 9" />
      <Button label="Next" onPress={next} />
      <Txt kind="meta">{NO_SECRETS}</Txt>
    </Screen>
  );
};

const NO_SECRETS = 'Please don’t add PINs, passwords or bank details. We won’t keep them.';

export const Notes = () => {
  const notes = useApp((state) => state.notes);
  const now = useNow('minute');
  const [query, setQuery] = useState('');
  const searching = keywords(query).length > 0;
  const { today, soon, know } = sortReminders(notes, now);
  const listed = [...today, ...soon, ...know];
  const old = notes.filter((note) => !listed.includes(note)).reverse();
  const found = searching ? searchNotes(query, notes).map((f) => f.note) : [...listed, ...old];
  return (
    <Screen back="Back" title="All reminders" speak={sayAll(found.slice(0, 12), now)}>
      {notes.length > 4 ? <Field label="Find one" value={query} onChangeText={setQuery} /> : null}
      {searching && bestNote(query, notes) ? <Txt kind="meta">The closest is at the top.</Txt> : null}
      {found.length === 0 ? <Txt>{searching ? 'We can’t find that one.' : 'Nothing yet.'}</Txt> : null}
      <Rows>
        {found.map((note) => (
          <ReminderRow key={note.id} note={note} now={now} />
        ))}
      </Rows>
    </Screen>
  );
};

export const NoteEdit = ({ id }: { id: string }) => {
  const now = useNow('minute');
  const [note] = useState(() => getState().notes.find((n) => n.id === id));
  const [words, setWords] = useState(note?.text ?? '');
  const [when, setWhen] = useState(note?.when);
  const [photo, setPhoto] = useState(note?.photo);
  const [problem, setProblem] = useState('');
  if (!note) return null;

  const moved = JSON.stringify(when) !== JSON.stringify(note.when);
  const save = () => {
    const secret = findSecret(words);
    if (secret) return setProblem(whyNot(secret));
    if (!words.trim()) return setProblem('There’s nothing written yet. Delete it below if you don’t need it.');
    if (moved && when && hasGone(when, now)) return setProblem(GONE);
    changeNote(id, {
      text: when ? tidyTask(words) : tidyNote(words),
      when,
      photo,
      // A new day or time means it still has to be done.
      ...(moved ? { done: undefined } : {}),
    });
    back();
    if (moved) void afterSaving(when, now);
    else showNotice('Saved');
  };
  return (
    <Screen back="Back" title="Change it" speak={[note.text, note.when ? whenWords(note.when, now) : null]}>
      <SpeakField label="Reminder" value={words} onChange={setWords} multiline />
      <Txt kind="h2">When?</Txt>
      <WhenPicker when={when} onChange={setWhen} now={now} />
      <PhotoPicker photo={photo} onChange={setPhoto} label={note.text} />
      {problem ? (
        <Txt kind="strong" accessibilityLiveRegion="polite">
          {problem}
        </Txt>
      ) : null}
      <Button label="Save" onPress={save} />
      <Button
        kind="secondary"
        label="Delete it"
        onPress={() => {
          back();
          removeNote(id);
        }}
      />
    </Screen>
  );
};

export const People = () => {
  const people = useApp((state) => state.people);
  const quiz = canQuiz(people).length >= PEOPLE_FOR_QUIZ;
  return (
    <Screen
      back="Back"
      title="People"
      speak={people.length > 0 ? people.map((p) => `${p.name}. ${p.fact}`) : ['Add a photo, a name and one thing to remember.']}
    >
      {people.length === 0 ? <Txt>Add a photo, a name and one thing to remember about them.</Txt> : null}
      {people.map((person) => (
        <Card
          key={person.id}
          photo={person.photo ? <OwnPhoto kept={person.photo} label={person.name} height={220} flush /> : null}
        >
          <View>
            <Txt kind="h2">{person.name}</Txt>
            {person.fact ? <Txt>{person.fact}</Txt> : null}
          </View>
          <LinkButton label="Change" said={`Change ${person.name}`} onPress={() => go('PersonEdit', { id: person.id })} />
        </Card>
      ))}
      <Button label="Add someone" onPress={() => go('PersonEdit', {})} />
      {quiz ? <Button kind="secondary" label="Practise their names" onPress={() => go('Game', { id: 'faces' })} /> : null}
    </Screen>
  );
};

export const PersonEdit = ({ id }: { id?: string }) => {
  const [person] = useState(() => getState().people.find((p) => p.id === id));
  const [name, setName] = useState(person?.name ?? '');
  const [fact, setFact] = useState(person?.fact ?? '');
  const [photo, setPhoto] = useState(person?.photo);
  const [problem, setProblem] = useState('');

  const save = () => {
    const secret = findSecret(fact);
    if (!name.trim()) return setProblem('Please add their name.');
    if (secret) return setProblem(whyNot(secret));
    savePerson({ id: person?.id ?? newId(), name: name.trim(), fact: fact.trim(), photo });
    back();
    showNotice(`${name.trim()} saved`);
  };
  return (
    <Screen
      back="Back"
      title={person ? person.name : 'Add someone'}
      speak={['Add a photo, their name and one thing to remember about them.']}
      waiting
    >
      <PhotoPicker photo={photo} onChange={setPhoto} label={name || 'The photo you’re adding'} />
      <SpeakField label="Their name" value={name} onChange={setName} />
      <SpeakField label="One thing to remember" value={fact} onChange={setFact} placeholder="Lives next door" multiline />
      {problem ? <Txt kind="strong">{problem}</Txt> : null}
      <Button label="Save" onPress={save} />
      {person ? (
        <Button
          kind="secondary"
          label={`Remove ${person.name}`}
          onPress={() => {
            back();
            removePerson(person.id);
          }}
        />
      ) : null}
    </Screen>
  );
};

const styles = StyleSheet.create({
  heading: { paddingTop: 10 },
  list: { gap: 8 },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  half: { flexBasis: '45%', flexGrow: 1 },
  stepper: { padding: 18, gap: 14 },
  row: { flexDirection: 'row', borderRadius: RADIUS_SMALL, backgroundColor: colour.card, overflow: 'hidden' },
  tick: { width: 70, alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1, minHeight: 80, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingRight: 20 },
  alone: { paddingLeft: 20 },
  pressed: { backgroundColor: colour.soft },
  grow: { flex: 1, gap: 2 },
  people: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: 18,
    padding: 20,
    borderRadius: RADIUS_SMALL,
    backgroundColor: colour.card,
  },
  person: { width: 92, alignItems: 'center', gap: 8 },
  everyone: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
});
