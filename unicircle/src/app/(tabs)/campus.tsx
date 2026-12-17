import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Linking, Platform, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, Group, IconTile, ListItem, Row, Screen } from '@/components/ui';
import CampusMapView from '@/components/campus-map-view';
import type { MapBox } from '@/components/campus-map';
import { actions, useApp } from '@/store';
import { colors, mode, radius, shadow, space, type } from '@/lib/theme';
import { asCampus, boxAround, directionsUrl, grow, knownCampus, lookUpCampus, searchCampus, searchPlaces, type Place } from '@/lib/campus';
import { metresBetween, TooFarError, walkDistance, walkingRoute, walkTime, type Turn, type Walk } from '@/lib/walk';
import { useMyLocation } from '@/lib/use-location';
import { closest, NEARBY, type NearbyKind } from '@/lib/nearby';

/** What students look for most. Most come straight from the map; the students' union is searched for by name. */
const QUICK: ({ kind: NearbyKind } | { label: string; icon: NearbyKind['icon']; query: string })[] = [
  ...NEARBY.slice(0, 4).map((kind) => ({ kind })),
  { label: 'Students’ union', icon: 'people-outline', query: 'students union' },
  ...NEARBY.slice(4).map((kind) => ({ kind })),
];
const CAFE = NEARBY[0];

type Trip =
  | { state: 'loading'; to: Place }
  | { state: 'ready'; to: Place; walk: Walk; fromMe: boolean }
  | { state: 'far'; to: Place; metres: number }
  | { state: 'no-location'; to: Place }
  | { state: 'error'; to: Place };

const lineBox = (line: [number, number][]): MapBox => {
  let s = 90, w = 180, n = -90, e = -180;
  for (const [lon, lat] of line) {
    s = Math.min(s, lat);
    n = Math.max(n, lat);
    w = Math.min(w, lon);
    e = Math.max(e, lon);
  }
  return [s, w, n, e];
};
/** Frame a place closely enough to see the building and the paths around it. */
const placeBox = (p: Place): MapBox => {
  const [s, w, n, e] = p.box;
  const km = Math.max((n - s) * 111, (e - w) * 111 * Math.cos((p.pin[0] * Math.PI) / 180));
  return km > 0.2 && km < 0.9 ? p.box : boxAround(p.pin, 0.35);
};
const arrival = (seconds: number) => {
  const d = new Date(Date.now() + seconds * 1000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** A turn arrow, as in a satnav. */
function TurnIcon({ turn, size = 38 }: { turn: Turn; size?: number }) {
  const rotate = { straight: 0, 'slight-left': -45, 'slight-right': 45, left: -90, right: 90, 'sharp-left': -135, 'sharp-right': 135, start: 0, arrive: 0 }[turn];
  const icon = turn === 'start' ? 'navigate' : turn === 'arrive' ? 'flag' : 'arrow-up';
  return (
    <View style={{ width: size, height: size, borderRadius: 12, backgroundColor: turn === 'arrive' ? colors.lavenderSoft : colors.blueSoft, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={18} color={turn === 'arrive' ? colors.lavenderInk : colors.blue} style={rotate ? { transform: [{ rotate: `${rotate}deg` }] } : undefined} />
    </View>
  );
}

/** A round button floating on the map. */
function MapButton({ icon, label, onPress, active, busy }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; active?: boolean; busy?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4} style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center' }}>
      {busy ? <ActivityIndicator size="small" color={colors.blue} /> : <Ionicons name={icon} size={20} color={active ? colors.blue : colors.text} />}
    </Pressable>
  );
}

/** A small round button in a card. */
function RoundButton({ icon, label, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name={icon} size={19} color={colors.text} />
    </Pressable>
  );
}

/** A map of the student's own campus: where they are, what's where, and the walk there. */
export default function Campus() {
  const s = useApp();
  const uni = s.profile.university;
  const insets = useSafeAreaInsets();
  const known = useMemo(() => knownCampus(uni), [uni]);
  const chosen = s.campus && s.campus.university === uni ? s.campus : undefined;
  const home: Place | undefined = chosen ?? known;
  const dark = mode === 'dark';
  const narrow = useWindowDimensions().width < 360;
  const loc = useMyLocation();

  // A university that isn't in our list is looked up once and remembered.
  const [finding, setFinding] = useState<'idle' | 'looking' | 'missing'>('idle');
  useEffect(() => {
    if (home || finding !== 'idle') return;
    setFinding('looking');
    lookUpCampus(uni)
      .then((p) => (p ? actions.setCampus({ ...asCampus(p), university: uni }) : setFinding('missing')))
      .catch(() => setFinding('missing'));
  }, [uni, home, finding]);

  const [focus, setFocus] = useState<Place | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[] | null>(null);
  // Set when the list is "closest to you / campus": its heading, and where distances are measured from.
  const [listHead, setListHead] = useState<{ title: string; from: [number, number]; fromMe: boolean; icon: NearbyKind['icon'] } | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [trip, setTrip] = useState<Trip | null>(null);
  const [stepsOpen, setStepsOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [sheetH, setSheetH] = useState(0);

  // Where the map looks. Bumping n moves it there.
  const [frame, setFrame] = useState<{ box: MapBox; n: number; animate?: boolean; minZoom?: number }>(() => ({ box: home?.box ?? [53.46, -2.24, 53.47, -2.22], n: 0, minZoom: 15 }));
  // Campus and places open close enough to read street names; a route is shown whole if it fits.
  const look = (box: MapBox, animate = true, minZoom = 15) => setFrame((f) => ({ box, n: f.n + 1, animate, minZoom }));
  const homeKey = home ? home.box.join(',') : '';
  useEffect(() => {
    if (home) look(home.box, false);
  }, [homeKey]);

  const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = (text: string) => {
    setNotice(text);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(''), 4500);
  };
  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  const me = loc.spot;
  const fromMe = (pin: [number, number]) => (me ? metresBetween([me.lat, me.lon], pin) : null);
  // The map moves around the campus and a little beyond it, and out to the student if they're nearby.
  const limit = useMemo<MapBox>(() => {
    const base = grow(home?.box ?? frame.box, 5);
    if (!me || !home || metresBetween([me.lat, me.lon], home.pin) > 8000) return base;
    return [Math.min(base[0], me.lat - 0.01), Math.min(base[1], me.lon - 0.015), Math.max(base[2], me.lat + 0.01), Math.max(base[3], me.lon + 0.015)];
  }, [homeKey, me && Math.round(me.lat * 200), me && Math.round(me.lon * 200)]);

  // "Nearby" means near the student when they're around campus, otherwise near the campus itself.
  const nearMe = !!me && !!home && metresBetween([me.lat, me.lon], home.pin) < 3000;
  const origin: [number, number] | null = nearMe && me ? [me.lat, me.lon] : (home?.pin ?? null);
  const originKey = origin ? `${Math.round(origin[0] * 1000)},${Math.round(origin[1] * 600)}` : '';

  // The closest café, shown on the campus card.
  const [cafe, setCafe] = useState<(Place & { metres: number }) | null>(null);
  useEffect(() => {
    setCafe(null);
    if (!origin) return;
    let live = true;
    closest(origin, CAFE, 1)
      .then((l) => live && setCafe(l[0] ?? null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [originKey]);

  const showNearby = async (kind: NearbyKind) => {
    if (!origin) return;
    Keyboard.dismiss();
    setQuery(kind.label);
    setSearching(true);
    setError('');
    const where = nearMe ? 'you' : 'campus';
    try {
      const found = await closest(origin, kind);
      setResults(found);
      setListHead({ title: `${kind.many} closest to ${where}`, from: origin, fromMe: nearMe, icon: kind.icon });
      if (!found.length) setError(`No ${kind.many.toLowerCase()} within a 20-minute walk of ${where}.`);
    } catch {
      setResults(null);
      setError('Couldn’t load the map. Check your connection and try again.');
    } finally {
      setSearching(false);
    }
  };

  const search = async (q = query) => {
    const text = q.trim();
    if (!text) return;
    Keyboard.dismiss();
    setSearching(true);
    setError('');
    setListHead(null);
    try {
      const found = home ? await searchCampus(text, home) : await searchPlaces(text);
      setResults(found);
      if (!found.length) setError(`Nothing found for “${text}”. Try another word, like “library”.`);
    } catch {
      setResults(null);
      setError('Couldn’t search right now. Check your connection and try again.');
    } finally {
      setSearching(false);
    }
  };

  const pick = (p: Place) => {
    setFocus(p);
    setResults(null);
    setListHead(null);
    setError('');
    look(placeBox(p));
  };
  const backToCampus = () => {
    setFocus(null);
    setTrip(null);
    setStepsOpen(false);
    if (home) look(home.box);
  };
  const clear = () => {
    setQuery('');
    setResults(null);
    setListHead(null);
    setError('');
    if (focus) backToCampus();
  };

  const locate = async () => {
    const spot = me ?? (await loc.locate());
    if (!spot) {
      say(Platform.OS === 'web' ? 'Couldn’t find where you are. Allow location for this site, then try again.' : 'Location is off for UniCircle. You can turn it on in Settings.');
      return;
    }
    if (home && metresBetween([spot.lat, spot.lon], home.pin) > 8000) {
      say(`You’re ${walkDistance(metresBetween([spot.lat, spot.lon], home.pin))} from campus.`);
      return;
    }
    look(boxAround([spot.lat, spot.lon], 0.4));
  };

  const endTrip = () => {
    setTrip(null);
    setStepsOpen(false);
    if (focus) look(placeBox(focus));
    else if (home) look(home.box);
  };

  const directions = async (to: Place, fromCampus = false) => {
    setStepsOpen(false);
    setTrip({ state: 'loading', to });
    const spot = fromCampus ? null : (me ?? (await loc.locate()));
    let from: [number, number] | null = spot ? [spot.lat, spot.lon] : null;
    // No location: a building on campus can still be shown from the middle of campus.
    if (!from && home && focus && to === focus) from = home.pin;
    if (!from) {
      setTrip({ state: 'no-location', to });
      return;
    }
    try {
      const walk = await walkingRoute(from, to.pin, to.name);
      setTrip({ state: 'ready', to, walk, fromMe: !!spot });
      look(lineBox(walk.line), true, 14);
    } catch (e) {
      setTrip(e instanceof TooFarError ? { state: 'far', to, metres: e.metres } : { state: 'error', to });
    }
  };

  const shown = focus ?? home;
  const routing = !!trip;
  const chipsShown = !!home && !focus && !routing && !results && !error;
  const bottom = 74 + Math.max(insets.bottom, 14) + space.lg; // clear the floating tab bar
  const openMaps = (p: Place) => Linking.openURL(directionsUrl(p));
  const away = focus ? fromMe(focus.pin) : null;
  const fromCampus = focus && home && away === null ? metresBetween(home.pin, focus.pin) : null;
  const topInset = chipsShown ? 52 : 8;

  const sheet = (() => {
    if (!shown) return null;
    if (trip?.state === 'loading')
      return (
        <Row gap={space.md}>
          <ActivityIndicator color={colors.blue} />
          <View style={{ flex: 1 }}>
            <Text style={type.bodyStrong} numberOfLines={1}>
              Finding the best way…
            </Text>
            <Text style={type.caption} numberOfLines={1}>
              Walking to {trip.to.name}
            </Text>
          </View>
        </Row>
      );
    if (trip?.state === 'ready') {
      const { walk } = trip;
      const next = walk.steps[0];
      return (
        <View>
          <Row gap={space.sm}>
            <Text style={[type.title, { color: colors.text, flex: 1 }]} numberOfLines={1}>
              {walkTime(walk.seconds)}
            </Text>
            <RoundButton icon="open-outline" label="Open in Maps" onPress={() => openMaps(trip.to)} />
            <RoundButton icon="close" label="End route" onPress={endTrip} />
          </Row>
          <Text style={[type.caption, { color: colors.text, fontWeight: '600', marginTop: 2 }]} numberOfLines={1}>
            {walkDistance(walk.metres)} · Arrive {arrival(walk.seconds)}
          </Text>
          <Text style={[type.caption, { marginTop: 1 }]} numberOfLines={1}>
            {trip.fromMe ? `Walk to ${trip.to.name}` : `From campus centre to ${trip.to.name}`}
          </Text>
          <Pressable
            onPress={() => setStepsOpen((o) => !o)}
            accessibilityRole="button"
            accessibilityLabel={stepsOpen ? 'Hide steps' : `Show all ${walk.steps.length} steps`}
            style={{ marginTop: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: 8, paddingRight: space.md, borderRadius: radius.md, backgroundColor: colors.surfaceAlt }}
          >
            <TurnIcon turn={next.turn} size={34} />
            <Text style={[type.body, { flex: 1, fontSize: 15, lineHeight: 20 }]} numberOfLines={2}>
              {next.text}
            </Text>
            <Text style={[type.caption, { fontWeight: '600' }]}>{stepsOpen ? 'Hide' : 'Steps'}</Text>
            <Ionicons name={stepsOpen ? 'chevron-down' : 'chevron-up'} size={16} color={colors.textMuted} />
          </Pressable>
        </View>
      );
    }
    if (trip) {
      const title = trip.state === 'far' ? `You’re ${walkDistance(trip.metres)} away` : trip.state === 'no-location' ? 'Where are you?' : 'Couldn’t find a walking route';
      const caption =
        trip.state === 'far'
          ? 'That’s a long walk. Your maps app can show buses and trains.'
          : trip.state === 'no-location'
            ? 'Allow location for UniCircle to get directions from where you are.'
            : 'Check your connection and try again, or use your maps app.';
      return (
        <View>
          <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>{title}</Text>
              <Text style={[type.caption, { marginTop: 2 }]}>{caption}</Text>
            </View>
            <RoundButton icon="close" label="Close" onPress={endTrip} />
          </Row>
          {/* Side by side when they fit, one above the other on small phones */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md }}>
            <Button label="Open in Maps" small variant="accent" onPress={() => openMaps(trip.to)} style={{ flexGrow: 1, flexBasis: 120, paddingHorizontal: space.sm }} />
            {trip.state === 'far' && focus && home ? (
              <Button label="From campus" small variant="secondary" onPress={() => directions(trip.to, true)} style={{ flexGrow: 1, flexBasis: 120, paddingHorizontal: space.sm }} />
            ) : trip.state !== 'far' ? (
              <Button label="Try again" small variant="secondary" onPress={() => directions(trip.to)} style={{ flexGrow: 1, flexBasis: 120, paddingHorizontal: space.sm }} />
            ) : null}
          </View>
        </View>
      );
    }
    const caption = focus
      ? [
          away !== null && away < 20000 ? `${walkDistance(away)} away` : fromCampus !== null && fromCampus > 30 && fromCampus < 20000 ? `${walkDistance(fromCampus)} from campus` : '',
          focus.detail,
        ]
          .filter(Boolean)
          .join(' · ') || 'Pinned on the map'
      : cafe
        ? ''
        : 'Your campus';
    return (
      <View>
        <Row gap={space.md}>
          <Text style={[type.bodyStrong, { flex: 1, minWidth: 0 }]} numberOfLines={2}>
            {shown.name}
          </Text>
          {narrow ? (
            // Small phones: a round button, so the name has room.
            <Pressable
              onPress={() => directions(shown)}
              accessibilityRole="button"
              accessibilityLabel="Directions"
              hitSlop={6}
              style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}
            >
              <Ionicons name="navigate" size={19} color={colors.white} />
            </Pressable>
          ) : (
            <Button label="Directions" icon="navigate" small variant="accent" onPress={() => directions(shown)} />
          )}
        </Row>
        {/* Under the name, across the whole card so it isn't cut short */}
        {caption ? (
          <Text style={[type.caption, { marginTop: 2 }]} numberOfLines={1}>
            {caption}
          </Text>
        ) : null}
        {!focus && cafe ? (
          <Pressable
            onPress={() => pick(cafe)}
            accessibilityRole="button"
            accessibilityLabel={`Closest café: ${cafe.name}, ${walkDistance(cafe.metres)} ${nearMe ? 'away' : 'from campus'}`}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.sm,
              marginTop: space.sm,
              paddingTop: space.sm,
              borderTopWidth: 1,
              borderTopColor: colors.border,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Ionicons name={CAFE.icon} size={17} color={colors.lavenderInk} />
            <Text style={[type.caption, { flex: 1, minWidth: 0 }]} numberOfLines={1}>
              <Text style={{ color: colors.text, fontWeight: '600' }}>{cafe.name}</Text> · closest café
            </Text>
            <Text style={[type.caption, { color: colors.text, fontWeight: '600' }]}>{walkDistance(cafe.metres)}</Text>
            <Ionicons name="chevron-forward" size={15} color={colors.textFaint} />
          </Pressable>
        ) : null}
        {focus ? (
          <Row gap={space.lg} style={{ marginTop: space.sm + 2, flexWrap: 'wrap', rowGap: space.sm }}>
            {home ? (
              <Pressable onPress={backToCampus} hitSlop={8} accessibilityRole="button">
                <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>‹ Back to campus</Text>
              </Pressable>
            ) : null}
            {!focus.nearby ? (
              <Pressable
                onPress={() => {
                  actions.setCampus({ ...asCampus(focus), university: uni });
                  setFocus(null);
                  setQuery('');
                }}
                hitSlop={8}
                accessibilityRole="button"
              >
                <Text style={[type.caption, { color: colors.lavenderInk, fontWeight: '700' }]}>Set as my campus</Text>
              </Pressable>
            ) : null}
          </Row>
        ) : chosen && known ? (
          <Pressable onPress={() => actions.setCampus(undefined)} hitSlop={8} style={{ marginTop: space.sm + 2, alignSelf: 'flex-start' }} accessibilityRole="button">
            <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>Use the main campus</Text>
          </Pressable>
        ) : null}
      </View>
    );
  })();

  return (
    <Screen title="Campus" subtitle={uni} scroll={false}>
      {/* Search (put away while walking somewhere) */}
      {!routing ? (
        <View style={{ paddingHorizontal: space.xl, marginBottom: space.md }}>
          <Row
            gap={space.sm}
            style={{ height: 50, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingLeft: space.lg, paddingRight: 6 }}
          >
            <Ionicons name="search" size={18} color={colors.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={() => search()}
              placeholder={home ? 'Find a building, library, café…' : 'Search for your campus'}
              placeholderTextColor={colors.textFaint}
              returnKeyType="search"
              accessibilityLabel="Search the campus map"
              style={[type.body, { flex: 1, minWidth: 0, outlineStyle: 'none' } as object]}
            />
            {searching ? <ActivityIndicator color={colors.textMuted} style={{ marginRight: space.md }} /> : null}
            {query || focus ? (
              <Pressable onPress={clear} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search" style={{ padding: 8 }}>
                <Ionicons name="close-circle" size={20} color={colors.textFaint} />
              </Pressable>
            ) : null}
          </Row>
        </View>
      ) : null}

      {/* The map fills the space; on short phones it keeps a usable size and the page scrolls instead. */}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, paddingHorizontal: space.xl, paddingBottom: bottom }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={{ flex: 1, minHeight: sheetH + 230, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceAlt }}>
          {home ? (
            <CampusMapView
              frame={frame}
              limit={limit}
              inset={{ top: topInset, bottom: sheetH + space.sm }}
              dark={dark}
              campus={{ lat: home.pin[0], lon: home.pin[1], name: home.name }}
              place={focus ? { lat: focus.pin[0], lon: focus.pin[1], name: focus.name } : null}
              me={me ? { lat: me.lat, lon: me.lon, accuracy: me.accuracy } : null}
              route={trip?.state === 'ready' ? { line: trip.walk.line, fromMe: trip.fromMe } : null}
            />
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
              {finding === 'missing' ? (
                <>
                  <IconTile icon="map-outline" size={52} />
                  <Text style={[type.subheading, { textAlign: 'center', marginTop: space.lg }]}>We couldn’t find {uni} on the map</Text>
                  <Text style={[type.caption, { textAlign: 'center', marginTop: 4 }]}>Search for your campus above, then tap “Set as my campus”.</Text>
                </>
              ) : (
                <>
                  <ActivityIndicator color={colors.lavenderInk} />
                  <Text style={[type.caption, { marginTop: space.md }]}>Finding {uni}…</Text>
                </>
              )}
            </View>
          )}

          {/* Quick searches, floating on the map */}
          {chipsShown ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ position: 'absolute', top: space.sm, left: 0, right: 58, flexGrow: 0 }}
              contentContainerStyle={{ paddingHorizontal: space.sm, paddingVertical: 4, gap: space.sm }}
              keyboardShouldPersistTaps="handled"
            >
              {QUICK.map((q) => {
                const label = 'kind' in q ? q.kind.label : q.label;
                return (
                  <View key={label} style={[{ borderRadius: radius.pill }, shadow as object]}>
                    <Chip
                      label={label}
                      icon={'kind' in q ? q.kind.icon : q.icon}
                      onPress={() => {
                        if ('kind' in q) showNearby(q.kind);
                        else {
                          setQuery(label);
                          search(q.query);
                        }
                      }}
                    />
                  </View>
                );
              })}
            </ScrollView>
          ) : null}

          {/* Find me, and back to campus */}
          {home && !results?.length && !stepsOpen ? (
            <View style={[{ position: 'absolute', right: space.sm, top: 44, borderRadius: 21, backgroundColor: colors.surface }, shadow as object]}>
              <MapButton icon={me ? 'locate' : 'locate-outline'} label="Show where I am" onPress={locate} active={!!me} busy={loc.status === 'asking'} />
              <View style={{ height: 1, marginHorizontal: 9, backgroundColor: colors.border }} />
              <MapButton icon="school-outline" label="Show my campus" onPress={backToCampus} />
            </View>
          ) : null}

          {notice ? (
            <View pointerEvents="none" style={{ position: 'absolute', top: topInset, left: space.md, right: 64, alignItems: 'flex-start' }}>
              <View style={[{ backgroundColor: colors.navy, borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: space.md }, shadow as object]}>
                <Text style={[type.caption, { color: colors.white }]}>{notice}</Text>
              </View>
            </View>
          ) : null}

          {/* Search results, over the map */}
          {results?.length || error ? (
            <View pointerEvents="box-none" style={{ position: 'absolute', top: space.sm, left: space.sm, right: space.sm, bottom: space.sm }}>
              {results?.length ? (
                <ScrollView style={[{ flexGrow: 0, borderRadius: radius.lg }, shadow as object]} keyboardShouldPersistTaps="handled">
                  {listHead ? (
                    <View style={{ backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderWidth: 1, borderBottomWidth: 0, borderColor: colors.border, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: 2 }}>
                      <Text style={[type.caption, { fontWeight: '700' }]}>{listHead.title}</Text>
                    </View>
                  ) : null}
                  <Group style={[{ marginHorizontal: 0 }, listHead ? { borderTopWidth: 0, borderTopLeftRadius: 0, borderTopRightRadius: 0 } : null]}>
                    {results.map((p) => {
                      const d = listHead ? metresBetween(listHead.from, p.pin) : fromMe(p.pin);
                      const far = d !== null && d < 20000 ? `${walkDistance(d)} ${listHead && !listHead.fromMe ? 'from campus' : 'away'}` : '';
                      return (
                        <ListItem
                          key={`${p.name}${p.pin[0]}${p.pin[1]}`}
                          title={p.name}
                          subtitle={[far, p.detail].filter(Boolean).join(' · ')}
                          left={<IconTile icon={listHead?.icon ?? 'location-outline'} />}
                          onPress={() => pick(p)}
                        />
                      );
                    })}
                  </Group>
                </ScrollView>
              ) : (
                <View style={[{ backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg }, shadow as object]}>
                  <Text style={type.caption}>{error}</Text>
                </View>
              )}
            </View>
          ) : null}

          {/* Every step of the walk */}
          {stepsOpen && trip?.state === 'ready' ? (
            <View pointerEvents="box-none" style={{ position: 'absolute', top: space.sm, left: space.sm, right: space.sm, bottom: sheetH + space.sm * 2 }}>
              <ScrollView style={[{ flexGrow: 0, borderRadius: radius.lg, backgroundColor: colors.surface }, shadow as object]} contentContainerStyle={{ paddingVertical: space.sm }}>
                {trip.walk.steps.map((st, i) => (
                  <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 9, paddingHorizontal: space.md }}>
                    <TurnIcon turn={st.turn} />
                    <Text style={[type.body, { flex: 1, fontSize: 15, lineHeight: 20 }]}>{st.text}</Text>
                    {st.metres ? <Text style={[type.caption, { fontWeight: '600' }]}>{walkDistance(st.metres)}</Text> : null}
                  </View>
                ))}
                <View style={{ paddingHorizontal: space.md, paddingVertical: space.sm }}>
                  <Button label={Platform.OS === 'android' ? 'Open in Google Maps' : 'Open in Maps'} icon="open-outline" small variant="secondary" onPress={() => openMaps(trip.to)} />
                </View>
              </ScrollView>
            </View>
          ) : null}

          {/* What's chosen, and the walk there */}
          {sheet && !results?.length ? (
            <View
              onLayout={(e) => setSheetH(Math.round(e.nativeEvent.layout.height))}
              style={[{ position: 'absolute', left: space.sm, right: space.sm, bottom: space.sm, backgroundColor: colors.surface, borderRadius: radius.lg, paddingVertical: space.md, paddingHorizontal: narrow ? space.md : space.lg }, shadow as object]}
            >
              {sheet}
            </View>
          ) : null}
        </View>
      </ScrollView>
    </Screen>
  );
}
