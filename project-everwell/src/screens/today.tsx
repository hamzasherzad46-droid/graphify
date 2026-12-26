import { useIsFocused } from '@react-navigation/native';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { isOn, PREVIEW } from '../config';
import { pageById } from '../content/pages';
import { routineById } from '../content/routines';
import { canShow } from '../content/signoff';
import { clockTime, dayKey, greeting, longDate } from '../lib/dates';
import { useNow } from '../lib/useNow';
import { go, openTab } from '../nav/nav';
import { startItem } from '../nav/start';
import { describeItem } from '../rules/plan';
import { markSeen, refreshPlan } from '../state/actions';
import { storiesOf } from '../state/alerts';
import { useApp } from '../state/store';
import type { Feel, PlanItem, SessionLog, State } from '../state/types';
import { Clock } from '../ui/clock';
import type { IconName } from '../ui/icons';
import { Button, LinkButton, Row } from '../ui/press';
import { Screen } from '../ui/screen';
import { Txt } from '../ui/text';
import { colour, FIELD } from '../ui/theme';
import { LeadStory, StoryDraft } from './scams';

const FELT: Record<Feel, string> = {
  better: 'You felt better afterwards.',
  same: 'You felt about the same afterwards.',
  worse: 'You felt worse afterwards, so we’ve eased off.',
};

const lastTime = (sessions: SessionLog[]): string | null => {
  const last = sessions[sessions.length - 1];
  if (!last?.feel) return null;
  return `Last time: ${routineById(last.routine)?.name}. ${FELT[last.feel]}`;
};

export const isWinter = (now: Date): boolean => now.getMonth() >= 9 || now.getMonth() <= 2;

/** At most one extra line a day, and only until it has been opened. */
const promptFor = (state: State, now: Date): { id: string; title: string; about: string; open: () => void } | null => {
  const winter = `vitamin-d-${now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1}`;
  const page = pageById('vitamin-d')!;
  if (isOn('boneHealth') && isWinter(now) && !state.seen[winter] && canShow(page))
    return { id: winter, title: page.title, about: 'A quick read', open: () => go('Page', { id: page.id }) };
  return null;
};

const LOOK: Record<PlanItem['kind'], { icon: IconName; tint: { paper: string; ink: string } }> = {
  move: { icon: 'exercise', tint: FIELD.Move },
  game: { icon: 'memory', tint: FIELD.Memory },
  tip: { icon: 'tech', tint: FIELD.Tech },
};

export const Today = () => {
  const focused = useIsFocused();
  const state = useApp((s) => s);
  const now = useNow('minute');

  // The day may have changed while the app was put away, or since the last look.
  useEffect(() => {
    if (focused) refreshPlan();
  }, [focused, state.plan, dayKey(now)]);

  const items = (state.plan?.items ?? []).map((item) => ({ item, ...describeItem(item, state, now, PREVIEW) }));
  const next = items.find(({ item }) => !item.done);
  const started = items.some(({ item }) => item.done);
  const last = lastTime(state.sessions);
  const prompt = promptFor(state, now);
  const news = storiesOf(state, 'latest')[0];
  const hello = state.name ? `${greeting(now)}, ${state.name}` : greeting(now);
  const label = !next ? null : started ? `Carry on with ${next.name}` : 'Start today’s plan';

  return (
    <Screen
      tab="Today"
      speak={[
        hello,
        `It’s ${clockTime(now).said} on ${longDate(now)}`,
        'Today’s plan',
        ...items.map(({ item, name, minutes }) => `${name}, ${item.done ? 'done' : `${minutes} minutes`}`),
        next ? null : 'That’s everything for today',
        last,
        prompt && `${prompt.title}. ${prompt.about}`,
        news && `Scam news. ${news.title}`,
      ]}
      top={
        <>
          <View style={styles.hello}>
            <Txt kind="h2" accessibilityRole="header" aria-level={1} style={styles.grow}>
              {hello}
            </Txt>
            <LinkButton icon="settings" label="Settings" onPress={() => go('Settings')} style={styles.settings} />
          </View>
          <Clock />
        </>
      }
    >
      <View>
        <Txt kind="h1" style={styles.heading}>
          Today’s plan
        </Txt>
        {items.map(({ item, name, minutes }) => (
          <Row
            key={item.kind}
            {...LOOK[item.kind]}
            title={name}
            note={item.done ? 'Done' : `${minutes} min`}
            onPress={() => startItem(item)}
          />
        ))}
      </View>
      {label ? (
        <Button label={label} onPress={() => startItem(next!.item)} />
      ) : (
        <Txt kind="strong">That’s everything for today. You can do any of it again if you’d like to.</Txt>
      )}
      {last ? <Txt kind="meta">{last}</Txt> : null}
      {prompt ? (
        <Row
          title={prompt.title}
          about={prompt.about}
          onPress={() => {
            markSeen(prompt.id);
            prompt.open();
          }}
        />
      ) : null}
      {news ? (
        <View style={styles.news}>
          <Txt kind="h1">Scam news</Txt>
          <StoryDraft story={news} />
          <LeadStory story={news} />
          <Button kind="secondary" label="See all scam news" onPress={() => openTab('Scams')} />
        </View>
      ) : null}
    </Screen>
  );
};

const styles = StyleSheet.create({
  hello: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  grow: { flex: 1, minWidth: 150 },
  settings: { backgroundColor: colour.page, paddingHorizontal: 14 },
  heading: { paddingBottom: 12 },
  news: { gap: 14, paddingTop: 12 },
});
