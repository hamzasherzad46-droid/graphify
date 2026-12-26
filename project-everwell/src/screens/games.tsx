import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { back, go, openTab } from '../nav/nav';
import {
  dealNext,
  dealPairs,
  dealRecall,
  emptyLog,
  GAME_RULES,
  nextResult,
  pairsResult,
  recallResult,
} from '../rules/games';
import { GAMES, gamesOn, PEOPLE_FOR_QUIZ } from '../rules/plan';
import { canQuiz, quizOrder } from '../rules/quiz';
import { answerPerson, finishGame } from '../state/actions';
import { getState, useApp } from '../state/store';
import type { GameId } from '../state/types';
import { Lines } from '../ui/bits';
import { OwnPhoto } from '../ui/photo';
import { Button, Choice, Press, Row, Rows } from '../ui/press';
import { Screen } from '../ui/screen';
import { Txt } from '../ui/text';
import { colour, RADIUS_SMALL } from '../ui/theme';

const nameOf = (id: GameId) => GAMES.find((game) => game.id === id)!.name;

interface Play {
  level: number;
  onEnd: (result: -1 | 0 | 1, words: string) => void;
}

/** Picks the game, keeps the level steady while it's played, and shows the ending. */
export const GameScreen = ({ id }: { id: GameId }) => {
  const [round, setRound] = useState(0);
  const [ending, setEnding] = useState<string | null>(null);
  const [level, setLevel] = useState(() => getState().games[id]?.level ?? 0);

  if (ending)
    return (
      <Screen title="That’s the end of the game" speak={[ending]} page="end" aloud>
        <Txt kind="big">{ending}</Txt>
        <Button label="Back to Today" onPress={() => openTab('Today')} />
        <Button
          kind="secondary"
          label="Play again"
          onPress={() => {
            setLevel(getState().games[id]?.level ?? 0);
            setRound(round + 1);
            setEnding(null);
          }}
        />
      </Screen>
    );

  const props: Play = {
    level,
    onEnd: (result, words) => {
      finishGame(id, result);
      setEnding(words);
    },
  };
  if (id === 'pairs') return <Pairs key={round} {...props} />;
  if (id === 'recall') return <Recall key={round} {...props} />;
  if (id === 'next') return <Next key={round} {...props} />;
  return <Faces key={round} {...props} />;
};

const Pairs = ({ level, onEnd }: Play) => {
  const [cards] = useState(() => dealPairs(level));
  const [found, setFound] = useState<string[]>([]);
  const [open, setOpen] = useState<number[]>([]);
  const [turns, setTurns] = useState(0);
  const wide = useApp((state) => state.textSize) === 'standard';
  const pairs = cards.length / 2;

  const turn = (key: number) => {
    // Two that don't match stay up for as long as someone likes, until the next press.
    const up = open.length === 2 ? [] : open;
    if (up.includes(key)) return;
    const now = [...up, key];
    if (now.length < 2) return setOpen(now);
    const [a, b] = now.map((k) => cards[k]!.word);
    const count = turns + 1;
    setTurns(count);
    if (a !== b) return setOpen(now);
    setOpen([]);
    const all = [...found, a!];
    setFound(all);
    if (all.length === pairs) onEnd(pairsResult(pairs, count), `You found all ${pairs} pairs.`);
  };

  const status =
    open.length === 2
      ? 'Not a pair. Press any card to carry on.'
      : open.length === 1
        ? 'Now find its match.'
        : found.length > 0
          ? `${found.length} of ${pairs} pairs found.`
          : GAME_RULES.pairs;
  return (
    <Screen
      back="Leave the game"
      title={nameOf('pairs')}
      speak={[status, ...open.map((key) => `Card ${key + 1} is ${cards[key]!.word}`)]}
    >
      <Txt accessibilityLiveRegion="polite">{status}</Txt>
      <View style={styles.cards}>
        {cards.map(({ key, word }) => {
          const done = found.includes(word);
          const up = done || open.includes(key);
          return (
            <Press
              key={key}
              disabled={done}
              onPress={() => turn(key)}
              accessibilityLabel={up ? `Card ${key + 1}, ${word}${done ? ', found' : ''}` : `Card ${key + 1}, face down`}
              style={({ pressed }) => [
                styles.cardBox,
                { flexBasis: wide ? '30%' : '45%' },
                up ? styles.cardUp : styles.cardDown,
                done && styles.cardDone,
                pressed && !up && styles.cardPressed,
              ]}
            >
              <Txt kind="strong" centre colour={colour.text} numberOfLines={1} adjustsFontSizeToFit>
                {up ? word : String(key + 1)}
              </Txt>
              {done ? <Txt kind="meta">Found</Txt> : null}
            </Press>
          );
        })}
      </View>
    </Screen>
  );
};

const Recall = ({ level, onEnd }: Play) => {
  const [{ learn, choices }] = useState(() => dealRecall(level));
  const [stage, setStage] = useState<'learn' | 'pick' | 'check'>('learn');
  const [picked, setPicked] = useState<string[]>([]);

  if (stage === 'learn')
    return (
      <Screen
        back="Leave the game"
        title="Read these words"
        speak={['Take as long as you like', ...learn]}
        page={stage}
      >
        <Txt>Take as long as you like.</Txt>
        <Lines items={learn} />
        <Button label="I’ve read them" onPress={() => setStage('pick')} />
      </Screen>
    );

  const right = picked.filter((word) => learn.includes(word));
  const missed = learn.filter((word) => !picked.includes(word));
  if (stage === 'check')
    return (
      <Screen
        title={missed.length === 0 ? 'You remembered them all' : right.length === 0 ? 'Not this time' : `You remembered ${right.length} of ${learn.length}`}
        speak={missed.length > 0 ? [right.length === 0 ? 'The words were' : 'The others were', ...missed] : []}
        page={stage}
        aloud
      >
        {missed.length > 0 ? (
          <>
            <Txt>The others were:</Txt>
            <Lines items={missed} />
          </>
        ) : null}
        <Button
          label="Finish"
          onPress={() =>
            onEnd(
              recallResult(right.length, picked.length - right.length, learn.length),
              `You remembered ${right.length} of ${learn.length} words.`,
            )
          }
        />
      </Screen>
    );

  return (
    <Screen
      back="Leave the game"
      title="Which words did you read?"
      speak={[`Choose ${learn.length}`, ...choices]}
      page={stage}
      waiting
    >
      <Txt>
        Choose {learn.length}. You’ve chosen {picked.length}.
      </Txt>
      <View style={styles.cards}>
        {choices.map((word) => (
          <Choice
            key={word}
            many
            label={word}
            chosen={picked.includes(word)}
            onPress={() => setPicked(picked.includes(word) ? picked.filter((w) => w !== word) : [...picked, word])}
            style={styles.half}
          />
        ))}
      </View>
      <Button label="Check them" onPress={() => setStage('check')} />
    </Screen>
  );
};

const Next = ({ level, onEnd }: Play) => {
  const [puzzles] = useState(() => dealNext(level));
  const [at, setAt] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  const [right, setRight] = useState(0);
  const puzzle = puzzles[at]!;
  const last = at === puzzles.length - 1;
  const reply = chosen === null ? null : chosen === puzzle.answer ? `Yes, it’s ${puzzle.answer}.` : `It’s ${puzzle.answer}.`;
  return (
    <Screen
      back="Leave the game"
      title="What comes next?"
      speak={reply ? [reply] : [...puzzle.shown, 'Choose from', ...puzzle.choices]}
      page={`${at}${reply}`}
      waiting={!reply}
    >
      <Txt kind="meta">
        Question {at + 1} of {puzzles.length}
      </Txt>
      <Lines items={puzzle.shown} />
      {reply ? (
        <>
          <Txt kind="big" accessibilityLiveRegion="polite">
            {reply}
          </Txt>
          <Button
            label={last ? 'Finish' : 'Next'}
            onPress={() => {
              if (last) return onEnd(nextResult(right, puzzles.length), `You got ${right} of ${puzzles.length}.`);
              setAt(at + 1);
              setChosen(null);
            }}
          />
        </>
      ) : (
        <View style={styles.list}>
          {puzzle.choices.map((choice) => (
            <Button
              key={choice}
              kind="secondary"
              label={choice}
              onPress={() => {
                setChosen(choice);
                if (choice === puzzle.answer) setRight(right + 1);
              }}
            />
          ))}
        </View>
      )}
    </Screen>
  );
};

const Faces = ({ onEnd }: Play) => {
  const [people] = useState(() => quizOrder(canQuiz(getState().people), new Date()));
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState(false);
  const [knew, setKnew] = useState(0);
  const person = people[at];
  if (!person)
    return (
      <Screen back="Back" title={nameOf('faces')} speak={['Add photos of two people first.']}>
        <Txt>Add photos of two people first.</Txt>
        <Button label="Back" onPress={back} />
      </Screen>
    );

  const answer = (knewIt: boolean) => {
    answerPerson(person.id, knewIt);
    const count = knew + (knewIt ? 1 : 0);
    if (at === people.length - 1)
      return onEnd(
        count === people.length ? 1 : count < people.length / 2 ? -1 : 0,
        count === people.length ? 'You knew everyone.' : 'We’ll show you the ones you missed again soon.',
      );
    setKnew(count);
    setShown(false);
    setAt(at + 1);
  };

  return (
    <Screen
      back="Leave the game"
      title={shown ? person.name : 'Who’s this?'}
      speak={shown ? [person.fact, 'Did you remember?'] : []}
      page={`${at}${shown}`}
      aloud={shown}
      waiting
    >
      <Txt kind="meta">
        Photo {at + 1} of {people.length}
      </Txt>
      <OwnPhoto kept={person.photo!} label={shown ? person.name : 'A photo of someone you know'} height={260} />
      {shown ? (
        <>
          {person.fact ? <Txt kind="big">{person.fact}</Txt> : null}
          <Button label="Yes, I knew" onPress={() => answer(true)} />
          <Button kind="secondary" label="Not this time" onPress={() => answer(false)} />
        </>
      ) : (
        <Button label="Show the name" onPress={() => setShown(true)} />
      )}
    </Screen>
  );
};

export const Games = () => {
  const people = useApp((state) => state.people);
  const log = useApp((state) => state.games);
  const list = gamesOn();
  const honest = 'We play these for fun. Nobody has shown that games like these prevent memory loss.';
  return (
    <Screen back="Back to Exercise" title="Games" speak={[...list.map((g) => `${g.name}. ${GAME_RULES[g.id]}`), honest]}>
      <Rows>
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
      </Rows>
      <Txt kind="meta">{honest}</Txt>
    </Screen>
  );
};

const styles = StyleSheet.create({
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  list: { gap: 12 },
  half: { flexBasis: '45%', flexGrow: 1 },
  cardBox: {
    flexGrow: 1,
    minHeight: 84,
    borderRadius: RADIUS_SMALL,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },
  cardDown: { backgroundColor: colour.accent, borderColor: colour.accent },
  cardPressed: { borderColor: colour.text },
  cardUp: { backgroundColor: colour.page, borderColor: colour.text, borderWidth: 3 },
  cardDone: { backgroundColor: colour.soft },
});
