import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  SPARK_ANSWER_MAX,
  SPARK_LEVEL_LABELS,
  type ConversationSummaryDto,
  type SparkAnswerDto,
  type SparkDto,
  type SparkLock,
  type SparkRoundDto,
} from '@undo/shared';
import { ApiError, errorMessage, get, post } from '../../lib/api';
import { keys } from '../../lib/cache';
import { useSession } from '../../lib/session';
import { Button, Field, Header, Loading, Notice, Screen, Section, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { goBack } from '../../features/navigation';
import { ChemistryBar } from '../../features/spark/ChemistryBar';
import { useSpark } from '../../features/spark/SparkBar';
import { radii, spacing, useColors } from '../../ui/theme';

function lockMessage(lock: SparkLock, name: string): string {
  switch (lock) {
    case 'voice_first_them':
      return `${name} uses Voice First, so Spark starts once ${name} has replied to a voice note from you.`;
    case 'voice_first_you':
      return `You use Voice First, so Spark starts once you’ve replied to ${name} in the chat.`;
    default:
      return `${name} can’t take part in Spark right now.`;
  }
}

function answerLine(round: SparkRoundDto, answer: SparkAnswerDto): string {
  const option = round.options && answer.choice !== null ? round.options[answer.choice] : null;
  return [option, answer.text].filter(Boolean).join(' · ');
}

export default function Spark() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const qc = useQueryClient();
  const { capabilities } = useSession();
  const on = !!capabilities?.features.spark;
  const convos = useQuery({ queryKey: keys.conversations, queryFn: () => get<ConversationSummaryDto[]>('/v1/conversations') });
  const summary = convos.data?.find((x) => x.conversationId === id);
  const name = summary?.other.displayName ?? 'Your match';
  const spark = useSpark(id, on);
  const data = spark.data;

  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [ideaBusy, setIdeaBusy] = useState(false);
  const [ideaError, setIdeaError] = useState<string | null>(null);
  const [choice, setChoice] = useState<0 | 1 | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [answerError, setAnswerError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const autoAsked = useRef(false);
  const autoIdea = useRef(false);

  const current = data?.current ?? null;
  const full = !!data && data.progress.done >= data.progress.target;

  // A new question (or theirs revealed) starts the answer box afresh.
  useEffect(() => {
    setChoice(current?.mine?.choice ?? null);
    setText(current?.mine?.text ?? '');
    setEditing(false);
    setAnswerError(null);
  }, [current?.id, current?.mine?.choice, current?.mine?.text]);

  function apply(next: SparkDto) {
    qc.setQueryData(keys.spark(id), next);
  }

  async function askNext() {
    setAsking(true);
    setAskError(null);
    try {
      apply(await post<SparkDto>(`/v1/conversations/${id}/spark/next`));
    } catch (err) {
      setAskError(errorMessage(err));
      if (err instanceof ApiError && err.status === 409) void spark.refetch();
    } finally {
      setAsking(false);
    }
  }

  async function getIdea(again: boolean) {
    setIdeaBusy(true);
    setIdeaError(null);
    try {
      apply(await post<SparkDto>(`/v1/conversations/${id}/spark/date-idea`, { again }));
    } catch (err) {
      setIdeaError(errorMessage(err));
      if (err instanceof ApiError && err.status === 409) void spark.refetch();
    } finally {
      setIdeaBusy(false);
    }
  }

  async function sendAnswer(round: SparkRoundDto) {
    setSending(true);
    setAnswerError(null);
    try {
      const trimmed = text.trim();
      apply(
        await post<SparkDto>(`/v1/conversations/${id}/spark/rounds/${round.id}/answer`, {
          choice: round.kind === 'choice' ? choice : null,
          text: trimmed ? trimmed : null,
        }),
      );
      setEditing(false);
    } catch (err) {
      setAnswerError(errorMessage(err));
      if (err instanceof ApiError && (err.status === 409 || err.status === 404)) void spark.refetch();
    } finally {
      setSending(false);
    }
  }

  // The first question is asked when Spark is first opened; later ones when either of you asks.
  useEffect(() => {
    if (!data || data.lock || data.current || !data.canAskNext || data.history.length > 0 || autoAsked.current) return;
    autoAsked.current = true;
    void askNext();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // When the bar fills, Spark suggests a date idea.
  useEffect(() => {
    if (!data || data.lock || !full || data.dateIdea || autoIdea.current) return;
    autoIdea.current = true;
    void getIdea(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, full]);

  const header = <Header title="Spark" onBack={() => goBack(`/chat/${id}`)} />;
  if (!on) {
    return (
      <Screen>
        {header}
        <Notice>Spark isn’t switched on here.</Notice>
      </Screen>
    );
  }
  if (spark.isLoading) {
    return (
      <Screen>
        {header}
        <Loading />
      </Screen>
    );
  }
  if (spark.error || !data) {
    const gone = spark.error instanceof ApiError && spark.error.status === 404;
    return (
      <Screen>
        {header}
        <Notice tone={gone ? 'info' : 'danger'}>
          {gone ? 'This conversation has ended, or Spark isn’t available for it.' : errorMessage(spark.error)}
        </Notice>
        {gone ? null : <Button label="Try again" kind="secondary" onPress={() => void spark.refetch()} />}
      </Screen>
    );
  }

  const answered = !!current?.mine;
  const showForm = !!current && (!answered || editing);
  const canSend =
    !!current && (current.kind === 'choice' ? choice !== null : text.trim().length > 0) && text.trim().length <= SPARK_ANSWER_MAX;
  const latest = data.history[0] ?? null;

  return (
    <Screen>
      {header}
      <Text muted style={{ marginBottom: spacing.lg }}>
        You and {name} get the same question. Answers stay hidden until you’ve both replied.
      </Text>

      <View style={{ marginBottom: spacing.xl }}>
        <ChemistryBar done={data.progress.done} target={data.progress.target} />
      </View>

      {data.lock ? <Notice>{lockMessage(data.lock, name)}</Notice> : null}

      {current ? (
        <View
          style={{ backgroundColor: c.surface, borderRadius: radii.card, padding: spacing.lg, gap: spacing.md, marginBottom: spacing.xl }}
          testID="spark-current"
        >
          <Text variant="overline" muted>
            Question {current.number} · {SPARK_LEVEL_LABELS[current.level]}
          </Text>
          <Text variant="displayS" testID="spark-question">
            {current.question}
          </Text>

          {showForm ? (
            <>
              {current.options ? (
                <View style={{ gap: spacing.xs }}>
                  {current.options.map((option, i) => {
                    const selected = choice === i;
                    return (
                      <Pressable
                        key={i}
                        accessibilityRole="radio"
                        aria-checked={selected}
                        accessibilityLabel={option}
                        onPress={() => setChoice(i as 0 | 1)}
                        testID={`spark-option-${i}`}
                        style={({ pressed }) => ({
                          minHeight: 52,
                          borderRadius: radii.input,
                          borderWidth: selected ? 2 : 1,
                          borderColor: selected ? c.primary : c.border,
                          backgroundColor: c.background,
                          paddingHorizontal: spacing.md,
                          paddingVertical: spacing.sm,
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: spacing.sm,
                          opacity: pressed ? 0.85 : 1,
                        })}
                      >
                        <View
                          style={{
                            width: 20,
                            height: 20,
                            borderRadius: 10,
                            borderWidth: 2,
                            borderColor: selected ? c.primary : c.textSecondary,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {selected ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.primary }} /> : null}
                        </View>
                        <Text style={{ flex: 1 }}>{option}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
              <Field
                label={current.kind === 'choice' ? 'Say why (optional)' : 'Your answer'}
                value={text}
                onChangeText={setText}
                multiline
                maxLength={SPARK_ANSWER_MAX}
                placeholder={current.kind === 'choice' ? 'A few words, if you like' : 'Write your answer'}
                hint={`${text.length}/${SPARK_ANSWER_MAX} · ${name} sees it once you’ve both answered`}
                style={{ minHeight: 88, textAlignVertical: 'top' }}
                testID="spark-text"
              />
              {answerError ? <Notice tone="danger">{answerError}</Notice> : null}
              <View style={{ gap: spacing.xs }}>
                <Button
                  label={answered ? 'Save my answer' : 'Send my answer'}
                  onPress={() => void sendAnswer(current)}
                  loading={sending}
                  disabled={!canSend || !!data.lock}
                  testID="spark-send"
                />
                {answered ? <Button label="Cancel" kind="ghost" onPress={() => setEditing(false)} /> : null}
              </View>
              {current.theyAnswered ? (
                <Text variant="secondary" muted>
                  {name} has answered. Answer to see what they said.
                </Text>
              ) : null}
            </>
          ) : current.mine ? (
            <>
              <View style={{ gap: spacing.xxs }}>
                <Text variant="caption" muted>
                  Your answer
                </Text>
                <Text testID="spark-my-answer">{answerLine(current, current.mine)}</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }} accessibilityLiveRegion="polite">
                <Icon name="spark" size={18} color={c.textSecondary} />
                <Text variant="secondary" muted style={{ flex: 1 }} testID="spark-waiting">
                  Waiting for {name}. You’ll both see the answers once they reply.
                </Text>
              </View>
              <Button label="Change my answer" kind="secondary" onPress={() => setEditing(true)} testID="spark-edit" />
            </>
          ) : null}
        </View>
      ) : asking ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xl }} testID="spark-asking">
          <ActivityIndicator color={c.primaryText} />
          <Text muted>Spark is writing a question for you both…</Text>
        </View>
      ) : (
        <View style={{ gap: spacing.sm, marginBottom: spacing.xl }}>
          {askError ? <Notice tone="danger">{askError}</Notice> : null}
          {latest ? <RoundCard round={latest} name={name} highlight /> : null}
          {data.canAskNext && !data.lock ? (
            <Button
              label={latest ? 'Next question' : 'Ask the first question'}
              icon="spark"
              onPress={() => void askNext()}
              testID="spark-next"
            />
          ) : !data.canAskNext && data.history.length >= data.maxRounds ? (
            <Notice>That’s every Spark question for you two. Keep the conversation going in the chat.</Notice>
          ) : null}
        </View>
      )}

      {full ? (
        <Section title="A first-date idea">
          {data.dateIdea ? (
            <View
              style={{ backgroundColor: c.surface, borderRadius: radii.card, padding: spacing.lg, gap: spacing.sm, borderLeftWidth: 3, borderLeftColor: c.accent }}
              testID="spark-date-idea"
            >
              <Text variant="title">{data.dateIdea.title}</Text>
              <Text>{data.dateIdea.idea}</Text>
              <Text variant="secondary" muted>
                {data.dateIdea.why}
              </Text>
              <Text variant="caption" muted>
                Somewhere public and easy to leave is best for a first meeting. Tell a friend where you’re going.
              </Text>
              {ideaError ? <Notice tone="danger">{ideaError}</Notice> : null}
              <Button label="Another idea" kind="secondary" onPress={() => void getIdea(true)} loading={ideaBusy} testID="spark-idea-again" />
            </View>
          ) : ideaBusy ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <ActivityIndicator color={c.primaryText} />
              <Text muted>Spark is thinking of a date idea…</Text>
            </View>
          ) : (
            <View style={{ gap: spacing.sm }}>
              {ideaError ? <Notice tone="danger">{ideaError}</Notice> : null}
              {data.lock ? null : <Button label="Suggest a date idea" onPress={() => void getIdea(false)} testID="spark-idea" />}
            </View>
          )}
        </Section>
      ) : null}

      {data.history.length > (current ? 0 : 1) ? (
        <Section title="Answered together">
          <View style={{ gap: spacing.sm }}>
            {(current ? data.history : data.history.slice(1)).map((round) => (
              <RoundCard key={round.id} round={round} name={name} />
            ))}
          </View>
        </Section>
      ) : null}

      <Text variant="caption" muted style={{ marginTop: spacing.md }}>
        Spark’s questions and date ideas are written by AI (Claude, made by Anthropic) from what’s on your two profiles: what you’re
        looking for, interests, languages, bio, prompt answers and songs, plus your answers here, and your cities for date ideas. Spark
        never reads your chat. Your answers are stored by UNDO, shown to {name} once you’ve both replied,
        and can be included if either of you reports the other.
      </Text>
    </Screen>
  );
}

function RoundCard({ round, name, highlight = false }: { round: SparkRoundDto; name: string; highlight?: boolean }) {
  const c = useColors();
  return (
    <View
      style={{
        backgroundColor: c.surface,
        borderRadius: radii.card,
        padding: spacing.md,
        gap: spacing.xs,
        borderWidth: highlight ? 1 : 0,
        borderColor: c.border,
      }}
      testID={`spark-round-${round.number}`}
    >
      <Text variant="overline" muted>
        {highlight ? 'You’ve both answered' : `Question ${round.number}`}
      </Text>
      <Text variant="title">{round.question}</Text>
      <View style={{ gap: spacing.xxs }}>
        <Text variant="secondary">
          <Text variant="secondary" muted>
            You:{' '}
          </Text>
          {round.mine ? answerLine(round, round.mine) : '—'}
        </Text>
        <Text variant="secondary">
          <Text variant="secondary" muted>
            {name}:{' '}
          </Text>
          {round.theirs ? answerLine(round, round.theirs) : '—'}
        </Text>
      </View>
    </View>
  );
}
