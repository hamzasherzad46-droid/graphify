import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  COACH_ABOUT_MAX,
  COACH_ABOUT_MIN,
  COACH_DAILY_REVIEWS,
  MAX_PROFILE_PROMPTS,
  PHOTO_ISSUE_LABELS,
  sortIntents,
  type CoachPromptDto,
  type CoachReviewDto,
  type CoachStateDto,
  type MeDto,
} from '@undo/shared';
import { del, errorMessage, fieldErrors, get, post, put } from '../../lib/api';
import { keys } from '../../lib/cache';
import { mediaUrl } from '../../lib/config';
import { useMe, useSession } from '../../lib/session';
import { Button, Chip, ChipRow, Field, Header, Loading, Notice, Screen, Section, Text } from '../../ui/components';
import { ConfirmSheet } from '../../ui/Sheet';
import { goBack } from '../../features/navigation';
import { radii, spacing, useColors } from '../../ui/theme';

type Pending =
  | { kind: 'bio'; text: string }
  | { kind: 'prompt'; prompt: CoachPromptDto }
  | { kind: 'delete' }
  | null;

export default function ProfileCoach() {
  const me = useMe();
  const { capabilities, setMe } = useSession();
  const c = useColors();
  const qc = useQueryClient();
  const on = !!capabilities?.features.profileCoach;
  const state = useQuery({ queryKey: keys.coach, queryFn: () => get<CoachStateDto>('/v1/me/coach'), enabled: on });
  const review = state.data?.review ?? null;

  const [about, setAbout] = useState('');
  const [aboutError, setAboutError] = useState<string | undefined>();
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // Keeps the sheet's wording while it slides away after `pending` is cleared.
  const lastPending = useRef<Pending>(null);
  if (pending) lastPending.current = pending;
  const sheet = pending ?? lastPending.current;

  // Starts from what they wrote last time.
  useEffect(() => {
    if (review && !about) setAbout(review.about);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [review?.createdAt]);

  const photos = me.photos.filter((p) => p.status !== 'rejected');
  const profile = me.profile;

  async function run() {
    setRunning(true);
    setRunError(null);
    setAboutError(undefined);
    setDone(null);
    try {
      const next = await post<CoachStateDto>('/v1/me/coach', { about });
      qc.setQueryData(keys.coach, next);
    } catch (err) {
      setRunError(errorMessage(err));
      setAboutError(fieldErrors(err).about);
    } finally {
      setRunning(false);
    }
  }

  async function useOrder(r: CoachReviewDto) {
    setBusy(true);
    setActionError(null);
    setDone(null);
    try {
      const known = new Set(me.photos.map((p) => p.id));
      const first = r.suggestedOrder.filter((id) => known.has(id));
      // Photos the review didn't see (added since, or not approved) keep their place after these.
      const rest = me.photos.map((p) => p.id).filter((id) => !first.includes(id));
      setMe(await put<MeDto>('/v1/me/photos/order', { photoIds: [...first, ...rest] }));
      await state.refetch();
      setDone('Your photos are in the suggested order.');
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirmPending() {
    if (!pending) return;
    setBusy(true);
    setActionError(null);
    setDone(null);
    try {
      if (pending.kind === 'delete') {
        await del('/v1/me/coach');
        qc.setQueryData<CoachStateDto>(keys.coach, { review: null });
        setAbout('');
        setDone('Your review was deleted.');
      } else if (profile) {
        const base = {
          displayName: profile.displayName,
          bio: profile.bio,
          gender: profile.gender,
          intents: sortIntents(profile.intents),
          languages: profile.languages,
          interests: profile.interests,
          countryCode: profile.countryCode,
          city: profile.city,
        };
        if (pending.kind === 'bio') {
          // Prompts are left out, so the saved ones stay as they are.
          setMe(await put<MeDto>('/v1/me/profile', { ...base, bio: pending.text }));
          setDone('Your bio was updated.');
        } else {
          const { promptId, answer } = pending.prompt;
          const saved = profile.prompts.map((p) => ({ promptId: p.promptId, answer: p.answer }));
          const prompts = saved.some((p) => p.promptId === promptId)
            ? saved.map((p) => (p.promptId === promptId ? { promptId, answer } : p))
            : [...saved, { promptId, answer }];
          setMe(await put<MeDto>('/v1/me/profile', { ...base, prompts }));
          await state.refetch();
          setDone('Your prompt answer was updated.');
        }
      }
      setPending(null);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const header = <Header title="Profile Coach" onBack={() => goBack()} />;
  if (!on) {
    return (
      <Screen>
        {header}
        <Notice>Profile Coach isn’t switched on here.</Notice>
      </Screen>
    );
  }

  const aboutLength = about.trim().length;
  return (
    <Screen>
      {header}
      <Text muted style={{ marginBottom: spacing.lg }}>
        Tell the coach about yourself. It reviews each photo honestly, suggests the best order, writes three bios in your own voice and
        helps with your prompt answers. Nothing changes on your profile unless you choose it.
      </Text>

      {photos.length === 0 ? (
        <View style={{ marginBottom: spacing.lg }}>
          <Notice>Add at least one photo first, so the coach has something to review.</Notice>
          <Button label="Add photos" kind="secondary" onPress={() => router.push('/settings/photos')} />
        </View>
      ) : null}

      <Field
        label="Describe yourself"
        value={about}
        onChangeText={setAbout}
        multiline
        maxLength={COACH_ABOUT_MAX}
        placeholder="Your personality, what you’re into, your niche, how your friends would describe you"
        hint={`${about.length}/${COACH_ABOUT_MAX} · at least ${COACH_ABOUT_MIN} characters · no links`}
        error={aboutError}
        style={{ minHeight: 120, textAlignVertical: 'top' }}
        testID="coach-about"
      />
      {runError ? <Notice tone="danger">{runError}</Notice> : null}
      <Button
        label={review ? 'Review my profile again' : 'Review my profile'}
        icon="spark"
        onPress={() => void run()}
        loading={running}
        disabled={aboutLength < COACH_ABOUT_MIN || photos.length === 0}
        testID="coach-run"
      />
      {running ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md }} accessibilityLiveRegion="polite">
          <ActivityIndicator color={c.primaryText} />
          <Text muted style={{ flex: 1 }}>
            Looking at your photos and profile. This can take up to a minute.
          </Text>
        </View>
      ) : null}
      <Text variant="caption" muted style={{ marginTop: spacing.sm, marginBottom: spacing.xl }}>
        Up to {COACH_DAILY_REVIEWS} reviews a day. To write the review, your photos, what you write here, and your bio, prompt answers,
        interests, languages, what you’re looking for and songs are sent to Claude, an AI made by Anthropic. Your name, age, gender and
        location aren’t sent. Only you see the review.
      </Text>

      {done ? <Notice tone="success">{done}</Notice> : null}
      {actionError && !pending ? <Notice tone="danger">{actionError}</Notice> : null}

      {state.isLoading ? (
        <Loading />
      ) : state.error ? (
        <View style={{ gap: spacing.sm }}>
          <Notice tone="danger">{errorMessage(state.error)}</Notice>
          <Button label="Try again" kind="secondary" onPress={() => void state.refetch()} />
        </View>
      ) : review ? (
        <ReviewView
          review={review}
          bio={profile?.bio ?? ''}
          promptCount={profile?.prompts.length ?? 0}
          busy={busy}
          onUseOrder={() => void useOrder(review)}
          onUseBio={(text) => {
            setActionError(null);
            setPending({ kind: 'bio', text });
          }}
          onUsePrompt={(prompt) => {
            setActionError(null);
            setPending({ kind: 'prompt', prompt });
          }}
          onDelete={() => {
            setActionError(null);
            setPending({ kind: 'delete' });
          }}
        />
      ) : null}

      <ConfirmSheet
        visible={pending !== null}
        title={
          sheet?.kind === 'bio'
            ? 'Use this bio?'
            : sheet?.kind === 'prompt'
              ? sheet.prompt.current
                ? 'Replace your answer?'
                : 'Add this prompt?'
              : 'Delete this review?'
        }
        message={
          (actionError ? `${actionError}\n\n` : '') +
          (sheet?.kind === 'bio'
            ? `It replaces your current bio. You can change it any time in Edit profile.\n\n“${sheet.text}”`
            : sheet?.kind === 'prompt'
              ? `“${sheet.prompt.question}”\n\n${sheet.prompt.answer}\n\nYou can change it any time in Edit profile.`
              : 'The review is removed from UNDO. Your profile stays as it is.')
        }
        confirmLabel={sheet?.kind === 'delete' ? 'Delete review' : sheet?.kind === 'bio' ? 'Use this bio' : 'Use this answer'}
        danger={sheet?.kind === 'delete'}
        busy={busy}
        onCancel={() => {
          setPending(null);
          setActionError(null);
        }}
        onConfirm={() => void confirmPending()}
      />
    </Screen>
  );
}

function ReviewView({
  review,
  bio,
  promptCount,
  busy,
  onUseOrder,
  onUseBio,
  onUsePrompt,
  onDelete,
}: {
  review: CoachReviewDto;
  bio: string;
  promptCount: number;
  busy: boolean;
  onUseOrder: () => void;
  onUseBio: (text: string) => void;
  onUsePrompt: (prompt: CoachPromptDto) => void;
  onDelete: () => void;
}) {
  const c = useColors();
  const thumbs = new Map(review.photos.map((p) => [p.photoId, p.thumbUrl]));
  const card = { backgroundColor: c.surface, borderRadius: radii.card, padding: spacing.md, gap: spacing.xs } as const;
  return (
    <View testID="coach-review">
      <Text variant="overline" muted style={{ marginBottom: spacing.xs }}>
        Your review · {new Date(review.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
      </Text>
      {review.photosChanged ? (
        <Notice tone="warning">Your photos have changed since this review. Review again to include the new ones.</Notice>
      ) : null}
      <Text style={{ marginBottom: spacing.xl }} testID="coach-summary">
        {review.summary}
      </Text>

      <Section title={`Photos · ${review.photos.length}`}>
        <View style={{ gap: spacing.md }}>
          {review.photos.map((p, i) => (
            <View key={p.photoId} style={[card, { flexDirection: 'row', gap: spacing.md }]} testID={`coach-photo-${i + 1}`}>
              <Image
                source={{ uri: mediaUrl(p.thumbUrl) }}
                style={{ width: 84, height: 112, borderRadius: 10, backgroundColor: c.border }}
                accessibilityLabel={`Photo ${i + 1}`}
              />
              <View style={{ flex: 1, gap: spacing.xs }}>
                <Text variant="title" testID={`coach-score-${i + 1}`}>
                  {p.score}/10
                </Text>
                {p.issues.length ? (
                  <ChipRow>
                    {p.issues.map((issue) => (
                      <Chip key={issue} label={PHOTO_ISSUE_LABELS[issue]} />
                    ))}
                  </ChipRow>
                ) : null}
                {p.strengths ? (
                  <Text variant="secondary">
                    <Text variant="secondary" muted>
                      Works:{' '}
                    </Text>
                    {p.strengths}
                  </Text>
                ) : null}
                {p.improvements ? (
                  <Text variant="secondary">
                    <Text variant="secondary" muted>
                      Try:{' '}
                    </Text>
                    {p.improvements}
                  </Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      </Section>

      {review.suggestedOrder.length > 1 ? (
        <Section title="Suggested order">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.sm }} testID="coach-order">
            {review.suggestedOrder.map((id, i) => (
              <View key={id} style={{ alignItems: 'center', gap: 2 }}>
                <Image
                  source={thumbs.get(id) ? { uri: mediaUrl(thumbs.get(id)!) } : undefined}
                  style={{ width: 52, height: 70, borderRadius: 8, backgroundColor: c.surface }}
                  accessibilityLabel={`Position ${i + 1}`}
                />
                <Text variant="caption" muted>
                  {i + 1}
                </Text>
              </View>
            ))}
          </View>
          {review.orderReason ? <Text variant="secondary" style={{ marginBottom: spacing.sm }}>{review.orderReason}</Text> : null}
          {review.orderApplied ? (
            <Text variant="secondary" muted testID="coach-order-applied">
              Your photos are in this order.
            </Text>
          ) : (
            <Button label="Use this order" kind="secondary" onPress={onUseOrder} loading={busy} testID="coach-use-order" />
          )}
        </Section>
      ) : null}

      {review.variety ? (
        <Section title="Variety">
          <Text variant="secondary">{review.variety}</Text>
        </Section>
      ) : null}

      <Section title="Bio options">
        <View style={{ gap: spacing.md }}>
          {review.bios.map((text, i) => {
            const current = text.trim() === bio.trim();
            return (
              <View key={i} style={card} testID={`coach-bio-${i + 1}`}>
                <Text>{text}</Text>
                {current ? (
                  <Text variant="caption" muted>
                    This is your bio now.
                  </Text>
                ) : (
                  <Button label="Use this bio" kind="ghost" onPress={() => onUseBio(text)} testID={`coach-use-bio-${i + 1}`} />
                )}
              </View>
            );
          })}
        </View>
      </Section>

      {review.prompts.length ? (
        <Section title="Prompt help">
          <View style={{ gap: spacing.md }}>
            {review.prompts.map((p) => {
              const same = p.current !== null && p.current.trim() === p.answer.trim();
              const noRoom = p.current === null && promptCount >= MAX_PROFILE_PROMPTS;
              return (
                <View key={p.promptId} style={card} testID={`coach-prompt-${p.promptId}`}>
                  <Text variant="caption" muted>
                    {p.question}
                  </Text>
                  <Text>{p.answer}</Text>
                  {p.tip ? (
                    <Text variant="secondary" muted>
                      {p.tip}
                    </Text>
                  ) : null}
                  {p.current !== null && !same ? (
                    <Text variant="secondary" muted>
                      Your answer now: {p.current}
                    </Text>
                  ) : null}
                  {same ? (
                    <Text variant="caption" muted>
                      This is your answer now.
                    </Text>
                  ) : noRoom ? (
                    <Text variant="caption" muted>
                      You have {MAX_PROFILE_PROMPTS} prompts. Remove one in Edit profile to add this one.
                    </Text>
                  ) : (
                    <Button
                      label={p.current !== null ? 'Use this answer' : 'Add this prompt'}
                      kind="ghost"
                      onPress={() => onUsePrompt(p)}
                      testID={`coach-use-prompt-${p.promptId}`}
                    />
                  )}
                </View>
              );
            })}
          </View>
        </Section>
      ) : null}

      <Text variant="caption" muted style={{ marginBottom: spacing.md }}>
        Written by AI. It can get things wrong, so use what helps and leave the rest.
      </Text>
      <Button label="Delete this review" kind="danger" onPress={onDelete} testID="coach-delete" />
    </View>
  );
}
