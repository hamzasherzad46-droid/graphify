import { useIsFocused } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { isOn, PREVIEW } from '../config';
import { pageById } from '../content/pages';
import { routineById } from '../content/routines';
import { canShow } from '../content/signoff';
import { greeting, longDate } from '../lib/dates';
import { go } from '../nav/nav';
import { startItem } from '../nav/start';
import { describeItem } from '../rules/plan';
import { markSeen, refreshPlan } from '../state/actions';
import { liveAlerts } from '../state/alerts';
import { useApp } from '../state/store';
import type { Feel, SessionLog, State } from '../state/types';
import { Photo } from '../ui/photo';
import { Button, LinkButton, Row } from '../ui/press';
import { Screen } from '../ui/screen';
import { Txt } from '../ui/text';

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
  const alert = liveAlerts(state)[0];
  if (alert && !state.seen[alert.id])
    return { id: alert.id, title: 'New scam alert', about: alert.title, open: () => go('Alerts') };
  const winter = `vitamin-d-${now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1}`;
  const page = pageById('vitamin-d')!;
  if (isOn('boneHealth') && isWinter(now) && !state.seen[winter] && canShow(page))
    return { id: winter, title: page.title, about: 'A quick read', open: () => go('Page', { id: page.id }) };
  return null;
};

export const Today = () => {
  const focused = useIsFocused();
  const state = useApp((s) => s);
  const [now, setNow] = useState(() => new Date());

  // The day may have changed while the app was put away.
  useEffect(() => {
    if (!focused) return;
    const refresh = () => {
      setNow(new Date());
      refreshPlan();
    };
    refresh();
    const watching = AppState.addEventListener('change', (to) => to === 'active' && refresh());
    return () => watching.remove();
  }, [focused, state.plan]);

  const items = (state.plan?.items ?? []).map((item) => ({ item, ...describeItem(item, state, now, PREVIEW) }));
  const next = items.find(({ item }) => !item.done);
  const started = items.some(({ item }) => item.done);
  const last = lastTime(state.sessions);
  const prompt = promptFor(state, now);
  const hello = state.name ? `${greeting(now)}, ${state.name}` : greeting(now);
  const label = !next ? null : started ? `Carry on with ${next.name}` : 'Start today’s plan';

  return (
    <Screen
      speak={[
        longDate(now),
        hello,
        'Today’s plan',
        ...items.map(({ item, name, minutes }) => `${name}, ${item.done ? 'done' : `${minutes} minutes`}`),
        next ? null : 'That’s everything for today',
        last,
        prompt && `${prompt.title}. ${prompt.about}`,
      ]}
    >
      <View style={styles.top}>
        <Txt kind="meta" style={styles.grow}>
          {longDate(now)}
        </Txt>
        <LinkButton label="Settings" onPress={() => go('Settings')} style={styles.settings} />
      </View>
      <Txt kind="h1">{hello}</Txt>
      <Photo name="walking" height={226} />
      <View>
        <Txt kind="h2" style={styles.plan}>
          Today’s plan
        </Txt>
        {items.map(({ item, name, minutes }) => (
          <Row key={item.kind} title={name} note={item.done ? 'Done' : `${minutes} min`} onPress={() => startItem(item)} />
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
    </Screen>
  );
};

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', marginTop: -14, marginBottom: -14 },
  grow: { flex: 1 },
  settings: { paddingRight: 0, paddingLeft: 12 },
  plan: { paddingBottom: 10 },
});
