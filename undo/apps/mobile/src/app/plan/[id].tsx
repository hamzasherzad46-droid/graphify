import { useState } from 'react';
import { Linking, Pressable, ScrollView, Share, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MAX_PLAN_IDEAS, type PlanDto, type PlanIdeaDto, type PlanVote } from '@undo/shared';
import { ApiError, del, errorMessage, fieldErrors, get, post, put } from '../../lib/api';
import { applyPlan, keys } from '../../lib/cache';
import { Button, Chip, Field, Header, Loading, Notice, Screen, Section, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { ConfirmSheet } from '../../ui/Sheet';
import { goBack } from '../../features/navigation';
import {
  TIME_SLOTS,
  atSlot,
  calendarLink,
  chosenIdea,
  dayLabel,
  formatTime,
  formatWhen,
  isPast,
  mapsUrl,
  shareText,
  slotOpen,
  upcomingDays,
  voteSummary,
} from '../../features/planner/format';
import { radii, spacing, useColors } from '../../ui/theme';

const SAFETY =
  'Meet somewhere public, tell a friend where you’re going, and plan your own way there and home. If anything feels wrong, leave. You can report someone from the chat.';

export default function PlanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: keys.plan(id), queryFn: () => get<PlanDto>(`/v1/plans/${id}`) });
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const plan = query.data;

  /** Runs a change, shows the plan the server sends back, and explains a refusal. */
  async function act(key: string, fn: () => Promise<PlanDto>): Promise<boolean> {
    setBusy(key);
    setNotice(null);
    try {
      applyPlan(qc, await fn());
      return true;
    } catch (err) {
      // Problems with a field are shown next to it by the form.
      if (!Object.keys(fieldErrors(err)).length) setNotice(errorMessage(err));
      // Someone else may have changed the plan first: show it as it is now.
      if (err instanceof ApiError && err.status === 409) void query.refetch();
      return false;
    } finally {
      setBusy(null);
    }
  }

  const back = () => goBack(plan ? { pathname: '/chat/[id]', params: { id: plan.conversationId } } : '/plans');

  if (query.isLoading) return <Loading />;
  if (!plan) {
    const gone = query.error instanceof ApiError && query.error.status === 404;
    return (
      <Screen>
        <Header title="Plan" onBack={back} />
        <Notice tone={gone ? 'info' : 'danger'}>
          {gone ? 'This plan isn’t available any more. Plans end when a match ends.' : errorMessage(query.error)}
        </Notice>
        {gone ? <Button label="Your plans" kind="secondary" onPress={() => router.replace('/plans')} /> : <Button label="Try again" kind="secondary" onPress={() => void query.refetch()} />}
      </Screen>
    );
  }

  const name = plan.other.displayName ?? 'them';
  const chosen = chosenIdea(plan);

  return (
    <Screen>
      <Header title={plan.title} onBack={back} />
      <Text muted style={{ marginTop: -spacing.sm, marginBottom: spacing.lg }}>
        With {name}
      </Text>
      {notice ? (
        <Pressable accessibilityRole="button" accessibilityHint="Dismiss" onPress={() => setNotice(null)} testID="plan-notice">
          <Notice tone="danger">{notice}</Notice>
        </Pressable>
      ) : null}

      {plan.status === 'planning' ? (
        <Planning plan={plan} busy={busy} act={act} onCancel={() => setConfirmCancel(true)} />
      ) : plan.status === 'confirmed' && chosen ? (
        <Confirmed plan={plan} idea={chosen} busy={busy} act={act} onCancel={() => setConfirmCancel(true)} />
      ) : (
        <View style={{ gap: spacing.md }}>
          <Notice>
            {plan.status === 'cancelled'
              ? 'This plan was cancelled. Either of you can start a new one from the chat.'
              : `This plan has happened${chosen ? `: ${chosen.title}, ${formatWhen(chosen.startsAt)}` : ''}. You can start a new one from the chat.`}
          </Notice>
          <Button
            label="Back to the chat"
            kind="secondary"
            onPress={() => router.replace({ pathname: '/chat/[id]', params: { id: plan.conversationId } })}
          />
        </View>
      )}

      <ConfirmSheet
        visible={confirmCancel}
        title="Cancel this plan?"
        message={`${name} will see that it’s cancelled. You can start a new plan from the chat at any time.`}
        confirmLabel="Cancel plan"
        danger
        busy={busy === 'cancel'}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={() => {
          void act('cancel', () => post<PlanDto>(`/v1/plans/${plan.id}/cancel`)).then(() => setConfirmCancel(false));
        }}
      />
    </Screen>
  );
}

type Act = (key: string, fn: () => Promise<PlanDto>) => Promise<boolean>;

function Planning({ plan, busy, act, onCancel }: { plan: PlanDto; busy: string | null; act: Act; onCancel: () => void }) {
  const [adding, setAdding] = useState(plan.ideas.length === 0);
  const upcoming = plan.ideas.filter((i) => !isPast(i)).length;
  return (
    <View>
      <Text muted style={{ marginBottom: spacing.lg }}>
        Suggest what, where and when. Once you’ve both said yes to an idea, either of you can confirm it.
      </Text>

      {plan.ideas.length ? (
        <Section title={`Ideas (${plan.ideas.length})`}>
          <View style={{ gap: spacing.md }}>
            {plan.ideas.map((idea) => (
              <IdeaCard key={idea.id} plan={plan} idea={idea} busy={busy} act={act} />
            ))}
          </View>
        </Section>
      ) : null}

      {adding ? (
        <IdeaForm plan={plan} busy={busy === 'add'} act={act} onDone={() => setAdding(false)} canClose={plan.ideas.length > 0} />
      ) : upcoming < MAX_PLAN_IDEAS ? (
        <Button label="Suggest an idea" icon="plus" kind="secondary" onPress={() => setAdding(true)} testID="add-idea" />
      ) : (
        <Notice>A plan can hold {MAX_PLAN_IDEAS} ideas. Remove one of yours to add another.</Notice>
      )}

      <Button label="Cancel plan" kind="danger" onPress={onCancel} style={{ marginTop: spacing.xl }} testID="cancel-plan" />
    </View>
  );
}

function IdeaCard({ plan, idea, busy, act }: { plan: PlanDto; idea: PlanIdeaDto; busy: string | null; act: Act }) {
  const c = useColors();
  const past = isPast(idea);
  const bothYes = idea.myVote === 'yes' && idea.theirVote === 'yes';
  const vote = (v: PlanVote) =>
    act(`vote-${idea.id}`, () => put<PlanDto>(`/v1/plans/${plan.id}/ideas/${idea.id}/vote`, { vote: idea.myVote === v ? null : v }));
  return (
    <View
      testID="idea-card"
      style={{ borderRadius: radii.card, borderWidth: 1, borderColor: bothYes && !past ? c.primary : c.border, padding: spacing.md, gap: spacing.xs }}
    >
      <Text variant="title">{idea.title}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
        <Icon name="calendar" size={16} color={c.textSecondary} />
        <Text variant="secondary" muted>
          {formatWhen(idea.startsAt)}
        </Text>
      </View>
      {idea.place ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
          <Icon name="pin" size={16} color={c.textSecondary} />
          <Text variant="secondary" muted style={{ flex: 1 }}>
            {idea.place}
          </Text>
        </View>
      ) : null}
      <Text variant="caption" muted testID="idea-votes">
        {idea.proposedByMe ? 'Your idea' : plan.other.displayName ? `${plan.other.displayName}’s idea` : 'Their idea'} · {voteSummary(plan, idea)}
      </Text>

      {past ? (
        <Text variant="caption" color={c.warning}>
          This time has passed.
        </Text>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs }}>
          <VoteButton label="Yes" selected={idea.myVote === 'yes'} disabled={busy !== null} onPress={() => void vote('yes')} testID="vote-yes" />
          <VoteButton label="No" selected={idea.myVote === 'no'} disabled={busy !== null} onPress={() => void vote('no')} testID="vote-no" />
          {idea.proposedByMe ? (
            <VoteButton
              label="Remove"
              disabled={busy !== null}
              onPress={() => void act(`remove-${idea.id}`, () => del<PlanDto>(`/v1/plans/${plan.id}/ideas/${idea.id}`))}
              testID="remove-idea"
            />
          ) : null}
        </View>
      )}
      {bothYes && !past ? (
        <Button
          label="Confirm this plan"
          icon="check"
          loading={busy === `confirm-${idea.id}`}
          disabled={busy !== null}
          onPress={() => void act(`confirm-${idea.id}`, () => post<PlanDto>(`/v1/plans/${plan.id}/confirm`, { ideaId: idea.id }))}
          style={{ marginTop: spacing.sm }}
          testID="confirm-idea"
        />
      ) : null}
    </View>
  );
}

function VoteButton({ label, selected, disabled, onPress, testID }: {
  label: string;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole={selected === undefined ? 'button' : 'checkbox'}
      aria-checked={selected === undefined ? undefined : selected}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      testID={testID}
      style={({ pressed }) => ({
        minHeight: 40,
        minWidth: 64,
        paddingHorizontal: spacing.md,
        borderRadius: radii.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: selected ? c.primary : c.surface,
        borderWidth: selected ? 0 : 1,
        borderColor: c.border,
        opacity: disabled ? 0.6 : pressed ? 0.75 : 1,
      })}
    >
      <Text variant="caption" color={selected ? c.onPrimary : c.text}>
        {label}
      </Text>
    </Pressable>
  );
}

function IdeaForm({ plan, busy, act, onDone, canClose }: { plan: PlanDto; busy: boolean; act: Act; onDone: () => void; canClose: boolean }) {
  const c = useColors();
  const days = upcomingDays();
  const [title, setTitle] = useState('');
  const [place, setPlace] = useState('');
  const [day, setDay] = useState<number | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const chosenDay = day === null ? null : days[day]!;

  async function submit() {
    if (!chosenDay || slot === null) {
      setErrors({ startsAt: 'Choose a day and time' });
      return;
    }
    setErrors({});
    let failed: unknown = null;
    const ok = await act('add', () =>
      post<PlanDto>(`/v1/plans/${plan.id}/ideas`, { title, place, startsAt: atSlot(chosenDay, slot).toISOString() }).catch((err: unknown) => {
        failed = err;
        throw err;
      }),
    );
    if (ok) {
      setTitle('');
      setPlace('');
      setDay(null);
      setSlot(null);
      onDone();
    } else {
      setErrors(fieldErrors(failed));
    }
  }

  return (
    <View style={{ gap: spacing.xs }} testID="idea-form">
      <Text variant="overline" muted>
        Suggest an idea
      </Text>
      <Field
        label="What"
        value={title}
        onChangeText={setTitle}
        placeholder="Coffee, a walk, a gig…"
        maxLength={80}
        error={errors.title}
        testID="idea-title"
      />
      <Field
        label="Where (optional)"
        value={place}
        onChangeText={setPlace}
        placeholder="A café, park or venue"
        maxLength={120}
        error={errors.place}
        hint="A busy public place is best for a first meet. Links can’t be added."
        testID="idea-place"
      />
      <Text variant="caption" muted>
        Day
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs, paddingVertical: spacing.xxs }}>
        {days.map((d, i) => (
          <Chip
            key={d.toISOString()}
            label={dayLabel(d)}
            selected={day === i}
            onPress={() => {
              setDay(i);
              if (slot !== null && !slotOpen(d, slot)) setSlot(null);
            }}
            testID={`day-${i}`}
          />
        ))}
      </ScrollView>
      <Text variant="caption" muted style={{ marginTop: spacing.sm }}>
        Time
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs, paddingVertical: spacing.xxs }}>
        {TIME_SLOTS.filter((m) => !chosenDay || slotOpen(chosenDay, m)).map((m) => (
          <Chip
            key={m}
            label={formatTime(atSlot(days[0]!, m))}
            selected={slot === m}
            onPress={() => setSlot(m)}
            testID={`time-${m}`}
          />
        ))}
      </ScrollView>
      {errors.startsAt ? (
        <Text variant="caption" color={c.danger} accessibilityRole="alert">
          {errors.startsAt}
        </Text>
      ) : chosenDay && slot !== null ? (
        <Text variant="caption" muted>
          {formatWhen(atSlot(chosenDay, slot).toISOString())}
        </Text>
      ) : null}
      <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
        <Button label="Add idea" onPress={() => void submit()} loading={busy} disabled={!title.trim()} testID="submit-idea" />
        {canClose ? <Button label="Not now" kind="ghost" onPress={onDone} /> : null}
      </View>
    </View>
  );
}

function Confirmed({ plan, idea, busy, act, onCancel }: { plan: PlanDto; idea: PlanIdeaDto; busy: string | null; act: Act; onCancel: () => void }) {
  const c = useColors();
  const [shareFallback, setShareFallback] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  async function share() {
    try {
      await Share.share({ message: shareText(plan, idea) });
    } catch {
      // Some browsers have no share sheet: show the text to copy instead.
      setShareFallback(true);
    }
  }

  const open = (url: string, what: string) =>
    void Linking.openURL(url).catch(() => setLinkError(`Couldn’t open ${what} on this device.`));

  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ borderRadius: radii.card, backgroundColor: c.surface, padding: spacing.lg, gap: spacing.xs }} testID="confirmed-plan">
        <Text variant="overline" color={c.primaryText}>
          It’s a plan
        </Text>
        <Text variant="displayS">{idea.title}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
          <Icon name="calendar" size={18} color={c.textSecondary} />
          <Text muted>{formatWhen(idea.startsAt)}</Text>
        </View>
        {idea.place ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
            <Icon name="pin" size={18} color={c.textSecondary} />
            <Text muted style={{ flex: 1 }}>
              {idea.place}
            </Text>
          </View>
        ) : null}
      </View>

      {linkError ? <Notice tone="warning">{linkError}</Notice> : null}
      {plan.calendarUrl ? (
        <Button label="Add to calendar" icon="calendar" kind="secondary" onPress={() => open(calendarLink(plan.calendarUrl!), 'the calendar file')} testID="add-to-calendar" />
      ) : null}
      {idea.place ? (
        <Button label="Open in Maps" icon="map" kind="secondary" onPress={() => open(mapsUrl(idea.place!), 'Maps')} testID="open-maps" />
      ) : null}
      <Button label="Share with a friend" icon="share" kind="secondary" onPress={() => void share()} testID="share-plan" />
      {shareFallback ? (
        <Text selectable variant="secondary" style={{ padding: spacing.md, borderRadius: radii.card, borderWidth: 1, borderColor: c.border }}>
          {shareText(plan, idea)}
        </Text>
      ) : null}

      <Notice>{SAFETY}</Notice>

      <Button
        label="Change plans"
        kind="ghost"
        loading={busy === 'reopen'}
        onPress={() => void act('reopen', () => post<PlanDto>(`/v1/plans/${plan.id}/reopen`))}
        accessibilityHint="Goes back to choosing. Your ideas and votes are kept."
        testID="reopen-plan"
      />
      <Button label="Cancel plan" kind="danger" onPress={onCancel} testID="cancel-plan" />
    </View>
  );
}
