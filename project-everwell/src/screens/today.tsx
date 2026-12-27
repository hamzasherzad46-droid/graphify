import { useIsFocused } from '@react-navigation/native';
import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { isOn, PREVIEW } from '../config';
import { pageById } from '../content/pages';
import { canShow } from '../content/signoff';
import { clockTime, dayAndPart, dayKey, greeting, shortDate } from '../lib/dates';
import { useNow } from '../lib/useNow';
import { go, openTab } from '../nav/nav';
import { startItem } from '../nav/start';
import { describeItem } from '../rules/plan';
import { sortReminders } from '../rules/reminders';
import { markSeen, refreshPlan } from '../state/actions';
import { storiesOf } from '../state/alerts';
import { useApp } from '../state/store';
import type { PlanItem, State } from '../state/types';
import { Card } from '../ui/card';
import { Clock } from '../ui/clock';
import { Photo, type PhotoName } from '../ui/photo';
import { Button, LinkButton, Row, Rows } from '../ui/press';
import { Screen } from '../ui/screen';
import { Txt } from '../ui/text';
import { ReminderRow } from './reminders';
import { StoryCard } from './scams';

export const isWinter = (now: Date): boolean => now.getMonth() >= 9 || now.getMonth() <= 2;

/** Something short to read once the day's plan is done, and only until it has been opened. */
const readFor = (state: State, now: Date): { title: string; open: () => void } | null => {
  const winter = `vitamin-d-${now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1}`;
  const page = pageById('vitamin-d')!;
  if (!isOn('boneHealth') || !isWinter(now) || state.seen[winter] || !canShow(page)) return null;
  return {
    title: page.title,
    open: () => {
      markSeen(winter);
      go('Page', { id: page.id });
    },
  };
};

const photoFor = ({ kind, id }: PlanItem): PhotoName | null =>
  kind === 'game' ? null : kind === 'tip' ? 'laptop' : id === 'steady' ? 'band' : 'river';

const KINDS: Record<PlanItem['kind'], string> = { move: 'Exercise', game: 'Game', tip: 'Tech tip' };

export const Today = () => {
  const focused = useIsFocused();
  const state = useApp((s) => s);
  const now = useNow('minute');
  // On a small phone the photo gives way, so Start can be seen without scrolling.
  const short = useWindowDimensions().height < 700;

  // The day may have changed while the app was put away, or since the last look.
  useEffect(() => {
    if (focused) refreshPlan();
  }, [focused, state.plan, dayKey(now)]);

  const items = (state.plan?.items ?? []).map((item) => ({ item, ...describeItem(item, state, now, PREVIEW) }));
  const next = items.find(({ item }) => !item.done);
  const after = items.filter(({ item }) => !item.done).slice(1);
  const read = next ? null : readFor(state, now);
  const reminders = sortReminders(state.notes, now).today;
  const news = storiesOf(state, 'latest')[0];
  const hello = state.name ? `${greeting(now)}, ${state.name}` : greeting(now);
  const photo = next ? photoFor(next.item) : null;
  const about = next ? `${KINDS[next.item.kind]}, ${next.minutes} minutes` : '';
  const then = after.length > 0 ? `Then: ${after.map(({ name }) => name.toLowerCase()).join(', and ')}.` : null;

  return (
    <Screen
      corner={{ label: 'Settings', icon: 'settings', run: () => go('Settings') }}
      speak={[
        greeting(now),
        `It’s ${clockTime(now).time}`,
        dayAndPart(now),
        shortDate(now),
        next ? `${next.name}. ${about}` : 'All done for today',
        then,
        reminders.length > 0 && `Your reminders. ${reminders.map((note) => note.text).join('. ')}`,
        news && `Scam to know about. ${news.title}`,
      ]}
    >
      <View style={styles.top}>
        <Txt kind="h3" accessibilityRole="header" aria-level={1}>
          {hello}
        </Txt>
        <Clock />
      </View>
      {next ? (
        <Card
          paper={photo ? 'white' : 'accent'}
          photo={photo ? <Photo name={photo} height={short ? 120 : 210} flush /> : null}
        >
          <View style={styles.words}>
            <Txt kind={short ? 'h2' : 'h1'} aria-level={2}>
              {next.name}
            </Txt>
            <Txt>{about}</Txt>
          </View>
          <Button label="Start" said={`Start ${next.name}`} onPress={() => startItem(next.item)} />
          {then ? <Txt kind="meta">{then}</Txt> : null}
        </Card>
      ) : (
        <Card paper="accent">
          <Txt kind="h1" aria-level={2}>
            All done for today
          </Txt>
          <Txt>Well done. Come back tomorrow for something new.</Txt>
        </Card>
      )}
      {read ? <Row title={read.title} about="A quick read" onPress={read.open} /> : null}
      <Rows>
        <View style={styles.head}>
          <Txt kind="h2" style={styles.grow}>
            Reminders
          </Txt>
          <LinkButton icon="plus" label="Add" said="Add a reminder" onPress={() => go('Remember')} />
        </View>
        {reminders.length === 0 ? <Txt>Nothing to remember today.</Txt> : null}
        {reminders.map((note) => (
          <ReminderRow key={note.id} note={note} now={now} />
        ))}
      </Rows>
      {news ? (
        <Rows>
          <Txt kind="h2" style={styles.scam}>
            Scam to know about
          </Txt>
          <StoryCard story={news} lead />
          <LinkButton label="More scam news" onPress={() => openTab('Scams')} />
        </Rows>
      ) : null}
    </Screen>
  );
};

const styles = StyleSheet.create({
  top: { gap: 4, paddingBottom: 4 },
  words: { gap: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10 },
  grow: { flex: 1 },
  scam: { paddingTop: 10 },
});
