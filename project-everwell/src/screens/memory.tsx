import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { isOn } from '../config';
import { longDate } from '../lib/dates';
import { newId } from '../lib/id';
import { keepPhoto, type PhotoProblem, type Taken, takePhoto } from '../lib/photos';
import { back, go, swap } from '../nav/nav';
import { emptyLog, GAME_RULES } from '../rules/games';
import { bestNote, keywords, searchNotes, tidyNote } from '../rules/notes';
import { gamesOn, PEOPLE_FOR_QUIZ } from '../rules/plan';
import { canQuiz, quizOrder } from '../rules/quiz';
import { findSecret, whyNot } from '../rules/secrets';
import { addNote, changeNote, removeNote, removePerson, savePerson } from '../state/actions';
import { showDialog, showNotice } from '../state/live';
import { getState, useApp } from '../state/store';
import { Field, SpeakField } from '../ui/bits';
import { OwnPhoto } from '../ui/photo';
import { Button, LinkButton, Row } from '../ui/press';
import { Screen } from '../ui/screen';
import { Txt } from '../ui/text';
import { colour, RADIUS } from '../ui/theme';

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

export const MemoryTab = () => {
  const notes = useApp((state) => state.notes);
  const people = useApp((state) => state.people);
  const [shown, setShown] = useState(false);
  const newest = [...notes].reverse().slice(0, 2);
  const person = isOn('namesFaces') ? quizOrder(canQuiz(people), new Date(), 1)[0] : undefined;
  return (
    <Screen
      tab="Memory"
      title="Memory"
      speak={[
        'Tell us once. Ask us any time.',
        'What you’ve told us',
        ...newest.map((note) => `${note.text} ${longDate(note.at)}`),
        person && 'Who’s this?',
      ]}
      waiting
      top={
        <>
          <Txt>Tell us once. Ask us any time.</Txt>
          <Button label="Remember something" onPress={() => go('Remember')} />
        </>
      }
    >
      <View>
        <Txt kind="h2" style={styles.heading}>
          What you’ve told us
        </Txt>
        {newest.length === 0 ? (
          <Txt>Nothing yet. You could start with where you keep a spare key.</Txt>
        ) : (
          newest.map((note) => (
            <Row
              key={note.id}
              title={note.text}
              about={<Txt kind="meta">{longDate(note.at)}</Txt>}
              onPress={() => go('NoteEdit', { id: note.id })}
            />
          ))
        )}
        {notes.length > 0 ? <LinkButton label="See all of them" onPress={() => go('Notes')} /> : null}
      </View>
      {isOn('namesFaces') ? (
        person ? (
          <View style={styles.card}>
            <OwnPhoto kept={person.photo!} label="A photo of someone you know" height={138} />
            <View style={styles.cardText}>
              <Txt kind="h2">{shown ? person.name : 'Who’s this?'}</Txt>
              {shown && person.fact ? <Txt>{person.fact}</Txt> : null}
              <Button
                kind="secondary"
                label={shown ? 'Hide it' : 'Show the name'}
                onPress={() => setShown(!shown)}
              />
            </View>
          </View>
        ) : null
      ) : null}
      <View>
        {isOn('namesFaces') ? (
          <Row
            title="Who’s who"
            about={people.length > 0 ? 'Everyone you’ve added' : 'Add a photo and a name to look back at'}
            onPress={() => go('People')}
          />
        ) : null}
        <Row title="Games" about="Short, and just for fun" onPress={() => go('Games')} />
      </View>
    </Screen>
  );
};

/** Say or type it, check it, then save. Nothing is kept until someone says it's right. */
export const Remember = ({ text = '' }: { text?: string }) => {
  const [words, setWords] = useState(text);
  const [checking, setChecking] = useState(text !== '');
  const [photo, setPhoto] = useState<string>();
  const secret = findSecret(words);

  if (checking && secret)
    return (
      <Screen
        back="Back"
        onBack={() => setChecking(false)}
        title="We won’t keep that"
        speak={[whyNot(secret)]}
        page="secret"
        aloud
      >
        <Txt>{whyNot(secret)}</Txt>
        <Button
          label="Remember something else"
          onPress={() => {
            setWords('');
            setChecking(false);
          }}
        />
      </Screen>
    );

  if (checking)
    return (
      <Screen
        back="Back"
        onBack={() => setChecking(false)}
        title="Is this right?"
        speak={[tidyNote(words)]}
        page="check"
        aloud
        waiting
      >
        <View style={styles.quote}>
          <Txt kind="big">{tidyNote(words)}</Txt>
        </View>
        <PhotoPicker photo={photo} onChange={setPhoto} label="The photo you’re adding" />
        <Button
          label="Yes, remember it"
          onPress={() => {
            addNote(words, photo);
            swap('Notes');
            showNotice('We’ll remember that');
          }}
        />
        <Button kind="secondary" label="No, change it" onPress={() => setChecking(false)} />
      </Screen>
    );

  return (
    <Screen
      back="Back to Memory"
      title="What should we remember?"
      speak={['For example, my spare key is with Jean. Please don’t tell us PINs, passwords or bank details.']}
      page="write"
      waiting
    >
      <SpeakField
        label="Say it in your own words"
        value={words}
        onChange={setWords}
        multiline
        placeholder="My spare key is with Jean"
      />
      <Button
        label="Next"
        onPress={() => (words.trim().length > 2 ? setChecking(true) : showNotice('Say or type something first.'))}
      />
      <Txt kind="meta">Please don’t tell us PINs, passwords or bank details. We won’t keep them.</Txt>
    </Screen>
  );
};

export const Notes = () => {
  const notes = useApp((state) => state.notes);
  const [query, setQuery] = useState('');
  const searching = keywords(query).length > 0;
  const found = searching ? searchNotes(query, notes).map((f) => f.note) : [...notes].reverse();
  const best = searching ? bestNote(query, notes) : null;
  return (
    <Screen
      back="Back"
      title="What you’ve told us"
      speak={found.slice(0, 12).map((note) => `${note.text} You told us on ${longDate(note.at)}`)}
    >
      {notes.length > 4 ? <Field label="Find one" value={query} onChangeText={setQuery} /> : null}
      {best ? <Txt kind="meta">The closest is at the top.</Txt> : null}
      {found.length === 0 ? <Txt>{searching ? 'We can’t find that one.' : 'Nothing yet.'}</Txt> : null}
      <View>
        {found.map((note) => (
          <Row
            key={note.id}
            title={note.text}
            about={<Txt kind="meta">{longDate(note.at)}</Txt>}
            note={note.photo ? 'Photo' : undefined}
            onPress={() => go('NoteEdit', { id: note.id })}
          />
        ))}
      </View>
      <Button label="Remember something" onPress={() => go('Remember')} />
    </Screen>
  );
};

export const NoteEdit = ({ id }: { id: string }) => {
  const [note] = useState(() => getState().notes.find((n) => n.id === id));
  const [words, setWords] = useState(note?.text ?? '');
  const [photo, setPhoto] = useState(note?.photo);
  const [problem, setProblem] = useState('');
  if (!note) return null;

  const save = () => {
    const secret = findSecret(words);
    if (secret) return setProblem(whyNot(secret));
    if (!words.trim()) return setProblem('There’s nothing written yet. Delete it below if you don’t need it.');
    changeNote(id, { text: tidyNote(words), photo });
    back();
    showNotice('Saved');
  };
  return (
    <Screen back="Back" title="Change this" speak={[note.text, `You told us on ${longDate(note.at)}`]}>
      <Txt kind="meta">You told us on {longDate(note.at)}.</Txt>
      <SpeakField label="Your words" value={words} onChange={setWords} multiline />
      <PhotoPicker photo={photo} onChange={setPhoto} label={note.text} />
      {problem ? <Txt kind="strong">{problem}</Txt> : null}
      <Button label="Save" onPress={save} />
      <Button
        kind="secondary"
        label="Delete this"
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
      back="Back to Memory"
      title="Who’s who"
      speak={people.length > 0 ? people.map((p) => `${p.name}. ${p.fact}`) : ['Add a photo, a name and one thing to remember.']}
    >
      {people.length === 0 ? <Txt>Add a photo, a name and one thing to remember about them.</Txt> : null}
      {people.map((person) => (
        <View key={person.id} style={styles.card}>
          {person.photo ? <OwnPhoto kept={person.photo} label={person.name} height={180} /> : null}
          <View style={styles.cardText}>
            <Txt kind="h2">{person.name}</Txt>
            {person.fact ? <Txt>{person.fact}</Txt> : null}
            <LinkButton
              label={`Change ${person.name}`}
              onPress={() => go('PersonEdit', { id: person.id })}
              style={styles.onCard}
            />
          </View>
        </View>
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
      <SpeakField label="One thing to remember" value={fact} onChange={setFact} placeholder="Lives next door" />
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

export const Games = () => {
  const people = useApp((state) => state.people);
  const log = useApp((state) => state.games);
  const list = gamesOn();
  const honest = 'We play these for fun. Nobody has shown that games like these prevent memory loss.';
  return (
    <Screen back="Back to Memory" title="Games" speak={[...list.map((g) => `${g.name}. ${GAME_RULES[g.id]}`), honest]}>
      <View>
        {list.map(({ id, name }) => {
          const needsPeople = id === 'faces' && canQuiz(people).length < PEOPLE_FOR_QUIZ;
          return (
            <Row
              key={id}
              title={name}
              about={needsPeople ? 'Add photos of two people first.' : GAME_RULES[id]}
              note={(log[id] ?? emptyLog()).plays > 0 ? undefined : 'New'}
              onPress={() => (needsPeople ? go('People') : go('Game', { id }))}
            />
          );
        })}
      </View>
      <Txt kind="meta">{honest}</Txt>
    </Screen>
  );
};

const styles = StyleSheet.create({
  heading: { paddingBottom: 10 },
  list: { gap: 8 },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  half: { flexBasis: '45%', flexGrow: 1 },
  card: { backgroundColor: colour.bar, borderRadius: RADIUS + 6, overflow: 'hidden' },
  cardText: { padding: 18, gap: 10 },
  onCard: { backgroundColor: colour.page },
  quote: { backgroundColor: colour.bar, borderRadius: RADIUS, padding: 18 },
});
