/** The one box on Today. Type a line, see what it was taken to mean, tap Add. */
import { useRef, useState } from 'react';
import { Platform, Pressable, Text, TextInput, View, type TextInputInstance, type ViewInstance } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Chip, IconButton, IconTile, Row } from './ui';
import { affordLook } from './afford-answer';
import { actions, getState, useApp } from '@/store';
import { assignmentGuidance } from '@/ai/local';
import { uid } from '@/lib/id';
import { showToast } from '@/lib/toast';
import { colors, radius, space, type } from '@/lib/theme';
import { addDays, DAY_NAMES, fmtDate, fmtTime, startOfDay, weekday } from '@/lib/date';
import { gbpp } from '@/lib/money';
import { roundSafe, safePlan } from '@/lib/safe-spend';
import { parseQuick, type Quick, type QuickKind } from '@/lib/quick-add';
import { studyTime } from '@/lib/study-number';
import { minutesToday, planNow } from '@/lib/study-now';
import { reminderDue } from '@/lib/today';
import type { Money } from '@/data/types';

const KIND: Record<QuickKind, { label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }> = {
  spend: { label: 'Spending', icon: 'card-outline' },
  afford: { label: 'Can I afford it?', icon: 'help-circle-outline' },
  balance: { label: 'Bank balance', icon: 'refresh' },
  coursework: { label: 'Coursework', icon: 'document-text-outline' },
  exam: { label: 'Exam', icon: 'school-outline' },
  reminder: { label: 'Reminder', icon: 'alarm-outline' },
};

/** "Or it's…" */
const OR: Record<QuickKind, string> = { spend: 'spending', afford: 'a question', balance: 'my balance', coursework: 'coursework', exam: 'an exam', reminder: 'a reminder' };

const dayWords = (n: number, now: Date) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n < 7 ? DAY_NAMES[weekday(addDays(now, n))] : fmtDate(addDays(now, n)));

/** When something is due, as it'll be saved. Coursework is due at noon and exams start at 9:30 unless told otherwise, as in the full form. */
const dueAt = (q: Quick) => reminderDue(q.day ?? 0, q.time ?? (q.kind === 'coursework' ? '12:00' : q.kind === 'exam' ? '09:30' : undefined));

function detail(q: Quick, now: Date, moduleName?: string): string {
  const time = q.time ? ` at ${q.time}` : '';
  if (q.kind === 'spend') return [q.food ? 'Food shop' : 'Spending', q.day === -1 ? 'yesterday' : 'just now'].join(' · ');
  if (q.kind === 'reminder') {
    const at = q.day ?? 0;
    return `Reminder · ${q.repeat === 'daily' ? 'every day' : q.repeat === 'weekly' ? `every ${DAY_NAMES[weekday(addDays(now, at))]}` : dayWords(at, now)}${time}`;
  }
  if (q.day === null) return `${q.kind === 'exam' ? 'Exam' : q.coursework}. Add the day, like “fri ${q.kind === 'exam' ? '10am' : '5pm'}”`;
  const when = `${dayWords(q.day, now)} at ${fmtTime(dueAt(q))}`;
  return [q.kind === 'exam' ? `Exam · ${when}` : `${q.coursework} · due ${when}`, q.words ? `${q.words.toLocaleString('en-GB')} words` : '', moduleName].filter(Boolean).join(' · ');
}

export function QuickAdd() {
  const s = useApp();
  const m: Money = s.money;
  const input = useRef<TextInputInstance>(null);
  const box = useRef<ViewInstance>(null);
  const [text, setText] = useState('');
  const [as, setAs] = useState<QuickKind | undefined>();
  const [picked, setPicked] = useState<string | undefined>();
  const now = new Date();
  const q = parseQuick(text, now, s.modules, as);
  const plan = q && (q.kind === 'afford' || q.kind === 'spend') ? safePlan(m, now) : null;
  const look = q?.kind === 'afford' && plan?.ready ? affordLook(m, plan, now, q.amount!) : null;
  const work = q?.kind === 'coursework' || q?.kind === 'exam';
  const moduleId = picked ?? q?.moduleId ?? (s.modules.length === 1 ? s.modules[0].id : undefined);
  const moduleName = s.modules.find((x) => x.id === moduleId)?.name;
  const ready = !!q && (q.kind === 'spend' || q.kind === 'balance' || q.kind === 'afford' ? q.amount !== undefined : !!q.title && (!work || q.day !== null));

  const type_ = (t: string) => {
    setText(t);
    // Starting a new line forgets what the last one was corrected to.
    if (!t.trim()) {
      setAs(undefined);
      setPicked(undefined);
    }
  };
  const clear = () => type_('');
  /** On a phone the keyboard covers the lower half: bring the box to the top, so what it says is in view. */
  const focused = () => {
    if (Platform.OS !== 'web') return;
    setTimeout(() => (box.current as unknown as HTMLElement | null)?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }), 300);
  };

  const add = () => {
    if (!q || !ready) return;
    if (q.kind === 'balance') {
      clear();
      return router.push({ pathname: '/money/balance' as never, params: { amount: String(q.amount) } } as never);
    }
    if (q.kind === 'afford' && !plan?.ready) {
      clear();
      return router.push('/money/setup');
    }
    if (q.kind === 'spend' || q.kind === 'afford') {
      if (look?.answer === 'no') return;
      const at = q.kind === 'spend' && q.day === -1 ? addDays(now, -1) : now;
      const sp = actions.logSpend({ amount: q.amount!, category: q.food ? 'Food shop' : 'Other', note: q.title.slice(0, 40) || undefined, at: at.toISOString() });
      const p = safePlan(getState().money, new Date());
      showToast(
        {
          title: `${gbpp(q.amount!)} added`,
          body: !p.ready ? undefined : p.short ? 'That leaves you short for food and bills. Open Money to see what would fix it.' : p.over ? `${gbpp(p.over)} over today.` : `${gbpp(roundSafe(p.left))} left today`,
          action: { label: 'Undo', onPress: () => actions.removeSpend(sp.id) },
        },
        4000,
      );
      return clear();
    }
    if (q.kind === 'reminder') {
      const id = actions.addReminder(q.title.slice(0, 140), dueAt(q), !!q.time, q.repeat);
      showToast({
        title: 'Reminder added',
        body: q.repeat ? `${detail(q, now).replace('Reminder · e', 'E')}.` : q.day === null && !q.time ? 'For today. Tap it to set a time or another day.' : `${dayWords(q.day ?? 0, now)}${q.time ? ` at ${q.time}` : ''}.`,
        action: { label: 'Undo', onPress: () => actions.removeReminder(id) },
      });
      return clear();
    }
    const title = q.title.slice(0, 120);
    const due = dueAt(q);
    let id: string;
    if (q.kind === 'coursework') {
      const base = { moduleId: moduleId ?? '', title, kind: q.coursework, due, weight: 0, wordCount: q.words, brief: '', milestones: [], draft: '', submitted: false };
      const steps = assignmentGuidance({ ...base, id: '' }).plan.map((p) => ({ id: uid('ms'), title: p.title, due: p.due, done: false }));
      id = actions.addAssignment({ ...base, milestones: steps });
    } else id = actions.addExam({ moduleId: moduleId ?? '', title, date: due, room: 'TBC', format: 'Written exam', topics: [], plan: [] });
    const p = planNow(getState(), new Date());
    const today = p ? minutesToday(p) : 0;
    const url = q.kind === 'coursework' ? `/assignment/${id}` : `/exam/${id}`;
    showToast({ title: `${title} added`, body: today ? `Study today is now ${studyTime(today)}.` : 'Nothing to do for it today.', action: { label: 'Open', onPress: () => router.push(url as never) } }, 5000);
    clear();
  };

  return (
    <View ref={box} style={{ ...(Platform.OS === 'web' ? ({ scrollMarginTop: 72 } as object) : null), marginTop: space.sm, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: text ? colors.blue : colors.border }}>
      <Row gap={space.sm} style={{ paddingLeft: space.md, paddingRight: 6, minHeight: 56 }}>
        <Ionicons name="add-circle" size={26} color={colors.blue} />
        <TextInput
          ref={input}
          value={text}
          onChangeText={type_}
          onFocus={focused}
          placeholder="£6 lunch, essay due fri…"
          placeholderTextColor={colors.textFaint}
          // Return adds things. On a question it only puts the keyboard away: asking isn't buying.
          onSubmitEditing={() => (q?.kind === 'afford' ? input.current?.blur() : add())}
          returnKeyType="done"
          autoCorrect={false}
          maxLength={140}
          blurOnSubmit={false}
          accessibilityLabel="Add anything"
          accessibilityHint="Type spending, coursework, an exam or a reminder"
          style={[{ flex: 1, minWidth: 0, fontSize: 16, color: colors.text, paddingVertical: 15 }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null]}
        />
        {text ? <IconButton icon="close" label="Clear" size={40} onPress={() => (clear(), input.current?.focus())} /> : null}
      </Row>
      {q ? (
        <View style={{ borderTopWidth: 1, borderTopColor: colors.border, padding: space.md }}>
          <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
            {look ? <Ionicons name={look.icon} size={32} color={look.color} /> : <IconTile icon={KIND[q.kind].icon} size={36} />}
            <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
              <Text style={type.bodyStrong} numberOfLines={2}>
                {look
                  ? `${look.title}, ${gbpp(q.amount!)}`
                  : q.kind === 'afford'
                    ? `Can you afford ${gbpp(q.amount!)}?`
                    : q.kind === 'balance'
                      ? q.amount === undefined
                        ? 'Your bank balance'
                        : `${gbpp(q.amount)} in your account`
                      : q.kind === 'spend'
                        ? `${gbpp(q.amount!)}${q.title ? ` · ${q.title}` : ''}`
                        : q.title || KIND[q.kind].label}
              </Text>
              <Text style={[type.caption, { marginTop: 1 }]}>
                {look ? look.body : q.kind === 'afford' ? 'Four quick questions and you’ll always know.' : q.kind === 'balance' ? (q.amount === undefined ? 'Add the amount, like “balance £312.40”' : 'Next: check which bills are already in it') : detail(q, now, moduleName)}
              </Text>
            </View>
          </Row>

          {work && s.modules.length > 1 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.md }}>
              {s.modules.map((x) => (
                <Chip key={x.id} label={x.name} color={x.color} active={moduleId === x.id} onPress={() => setPicked(x.id)} />
              ))}
            </View>
          ) : null}

          <Row gap={8} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
            {look?.answer === 'no' ? null : (
              <Button
                label={q.kind === 'afford' ? (plan?.ready ? 'I bought it' : 'Work out my number') : q.kind === 'balance' ? 'Next' : q.kind === 'spend' ? `Add ${gbpp(q.amount!)}` : `Add ${q.kind === 'reminder' ? 'reminder' : q.kind === 'exam' ? 'exam' : 'coursework'}`}
                small
                disabled={!ready}
                onPress={add}
              />
            )}
          </Row>
          {q.also.length ? (
            <Row gap={space.md} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
              <Text style={type.caption}>Or it’s</Text>
              {q.also.map((k) => (
                <Pressable key={k} onPress={() => setAs(k)} hitSlop={12} accessibilityRole="button" accessibilityLabel={`It’s ${OR[k]}`}>
                  <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>{OR[k]}</Text>
                </Pressable>
              ))}
            </Row>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
