import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { EventDto, EventsDto, SwipeResultDto, WhosGoingDto } from '@undo/shared';
import { errorMessage, get, post, put } from '../../lib/api';
import { keys } from '../../lib/cache';
import { Button, Checkbox, Loading, Notice, Segmented, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { Sheet } from '../../ui/Sheet';
import { PersonCard } from '../PersonCard';
import { Avatar } from '../meet/Avatar';
import { radii, spacing, useColors } from '../../ui/theme';

type Scope = 'near' | 'wide';

/** "Sat 19 Dec · 23:00" from the venue's own local date and time. */
export function eventWhen(e: Pick<EventDto, 'localDate' | 'localTime'>): string {
  const [y, m, d] = e.localDate.split('-').map(Number);
  const day = new Date(y!, m! - 1, d!).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  return e.localTime ? `${day} · ${e.localTime}` : day;
}

export function EventsSection() {
  const c = useColors();
  const [scope, setScope] = useState<Scope>('near');
  const [open, setOpen] = useState<EventDto | null>(null);
  const q = useQuery({ queryKey: keys.events(scope), queryFn: () => get<EventsDto>(`/v1/irl/events?scope=${scope}`), staleTime: 5 * 60_000 });
  const d = q.data;

  return (
    <View style={{ gap: spacing.md }}>
      <Segmented
        label="Where"
        options={[
          { value: 'near', label: 'Near you' },
          { value: 'wide', label: 'Nearby cities too' },
        ]}
        value={scope}
        onChange={setScope}
        testID="events-scope"
      />
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <View style={{ gap: spacing.sm }}>
          <Notice tone="danger">{errorMessage(q.error)}</Notice>
          <Button label="Try again" kind="secondary" onPress={() => void q.refetch()} />
        </View>
      ) : !d?.available ? (
        <Notice>{d?.notice ?? 'Event listings aren’t connected on this copy of UNDO yet.'}</Notice>
      ) : (
        <>
          {d.notice ? <Notice>{d.notice}</Notice> : null}
          {d.events.length === 0 ? (
            <Text muted>No concerts, club nights or parties listed in the next 30 days. Try “Nearby cities too”.</Text>
          ) : (
            d.events.map((e) => <EventRow key={e.id} event={e} onPress={() => setOpen(e)} />)
          )}
          <Text variant="caption" muted>
            {d.attribution}
          </Text>
        </>
      )}
      <EventSheet event={open} scope={scope} onClose={() => setOpen(null)} />
      <View style={{ height: spacing.sm, backgroundColor: c.background }} />
    </View>
  );
}

function EventRow({ event, onPress }: { event: EventDto; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${event.name}. ${eventWhen(event)}. ${event.venue ?? ''}${event.mine.going ? '. You’re going' : ''}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: spacing.md,
        padding: spacing.sm,
        borderRadius: radii.card,
        borderWidth: 1,
        borderColor: event.mine.going ? c.accent : c.border,
        backgroundColor: pressed ? c.surface : 'transparent',
      })}
      testID="event-row"
    >
      <Image
        source={event.imageUrl ? { uri: event.imageUrl } : undefined}
        style={{ width: 88, height: 66, borderRadius: radii.input, backgroundColor: c.surface }}
        contentFit="cover"
        accessibilityIgnoresInvertColors
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="title" numberOfLines={2}>
          {event.name}
        </Text>
        <Text variant="secondary" muted numberOfLines={1}>
          {eventWhen(event)}
          {event.genre ? ` · ${event.genre}` : ''}
        </Text>
        <Text variant="secondary" muted numberOfLines={1}>
          {[event.venue, event.city, event.distanceKm !== null ? `${event.distanceKm} km` : null].filter(Boolean).join(' · ')}
        </Text>
        {event.mine.going || event.goingCount ? (
          <Text variant="caption" color={event.mine.going ? c.accent : c.textSecondary}>
            {event.mine.going ? 'You’re going' : ''}
            {event.mine.going && event.goingCount ? ' · ' : ''}
            {event.goingCount ? `${event.goingCount} on UNDO showing they’re going` : ''}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

function EventSheet({ event, scope, onClose }: { event: EventDto | null; scope: Scope; onClose: () => void }) {
  const c = useColors();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState<EventDto | null>(null);
  const [person, setPerson] = useState<WhosGoingDto['people'][number] | null>(null);
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const shown = current && event && current.id === event.id ? current : event;
  const going = useQuery({
    queryKey: keys.whosGoing(shown?.id ?? ''),
    queryFn: () => get<WhosGoingDto>(`/v1/irl/events/ticketmaster/${shown!.id}/going`),
    enabled: !!shown?.mine.going && !!shown.mine.visible,
  });

  async function setGoing(next: { going: boolean; visible: boolean }) {
    if (!shown) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await put<EventDto>(`/v1/irl/events/ticketmaster/${shown.id}/going`, next);
      setCurrent(updated);
      qc.setQueryData<EventsDto>(keys.events(scope), (d) => (d ? { ...d, events: d.events.map((e) => (e.id === updated.id ? updated : e)) } : d));
      void qc.invalidateQueries({ queryKey: ['irl-events'] });
      void qc.invalidateQueries({ queryKey: keys.whosGoing(updated.id) });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function like(userId: string) {
    setError(null);
    try {
      const res = await post<SwipeResultDto>('/v1/swipes', { targetId: userId, action: 'like' });
      setLiked((s) => new Set(s).add(userId));
      if (res.match) void qc.invalidateQueries({ queryKey: keys.conversations });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Sheet
      visible={!!event}
      onClose={() => {
        setPerson(null);
        setCurrent(null);
        setError(null);
        onClose();
      }}
      title={person ? undefined : shown?.name}
    >
      {person ? (
        <View style={{ gap: spacing.md }}>
          <PersonCard person={person} />
          {person.canLike && !liked.has(person.userId) ? (
            <Button label={`Like ${person.displayName}`} icon="heart" kind="accent" onPress={() => void like(person.userId)} />
          ) : liked.has(person.userId) ? (
            <Notice tone="success">Liked. If {person.displayName} likes you too, you’ll match.</Notice>
          ) : null}
          <Button label="Back to the event" kind="secondary" onPress={() => setPerson(null)} />
        </View>
      ) : shown ? (
        <View style={{ gap: spacing.md }}>
          {shown.imageUrl ? (
            <Image source={{ uri: shown.imageUrl }} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: radii.card }} contentFit="cover" />
          ) : null}
          <Text>
            {eventWhen(shown)}
            {'\n'}
            {[shown.venue, shown.city].filter(Boolean).join(', ')}
          </Text>
          <Button label="Tickets on Ticketmaster" icon="external" kind="secondary" onPress={() => void Linking.openURL(shown.url)} />
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Checkbox
            label="I’m going"
            checked={shown.mine.going}
            disabled={busy}
            onChange={(v) => void setGoing({ going: v, visible: v ? shown.mine.visible : false })}
            testID="im-going"
          />
          {shown.mine.going ? (
            <Checkbox
              label="Show me to others going"
              detail="Only people who are going and showing themselves can see you, and you them. Off by default."
              checked={shown.mine.visible}
              disabled={busy}
              onChange={(v) => void setGoing({ going: true, visible: v })}
              testID="show-going"
            />
          ) : null}
          {shown.mine.going && shown.mine.visible ? (
            <View style={{ gap: spacing.xs }}>
              <Text variant="overline" muted>
                Who else is going
              </Text>
              {going.isLoading ? (
                <Loading />
              ) : going.data?.people.length ? (
                going.data.people.map((p) => (
                  <Pressable
                    key={p.userId}
                    accessibilityRole="button"
                    accessibilityLabel={`${p.displayName}, ${p.age}. View profile`}
                    onPress={() => setPerson(p)}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs, opacity: pressed ? 0.7 : 1 })}
                  >
                    <Avatar uri={p.photos[0]?.thumbUrl} size={44} />
                    <Text style={{ flex: 1 }}>
                      {p.displayName}, {p.age}
                    </Text>
                    <Icon name="forward" size={18} color={c.textSecondary} />
                  </Pressable>
                ))
              ) : (
                <Text variant="secondary" muted>
                  Nobody else is showing themselves yet.
                </Text>
              )}
            </View>
          ) : null}
          <Text variant="caption" muted>
            Event listings from Ticketmaster. Tickets are sold by Ticketmaster, not UNDO.
          </Text>
        </View>
      ) : null}
    </Sheet>
  );
}
