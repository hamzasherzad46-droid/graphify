import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Keyboard, Linking, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, Group, IconTile, ListItem, Row, Screen } from '@/components/ui';
import { CampusMap } from '@/components/campus-map';
import { actions, useApp } from '@/store';
import { colors, mode, radius, shadow, space, type } from '@/lib/theme';
import { asCampus, directionsUrl, knownCampus, lookUpCampus, searchCampus, searchPlaces, type Place } from '@/lib/campus';

/** Quick searches students make most: the label shown, and what we search for. */
const QUICK: [string, string][] = [
  ['Library', 'library'],
  ['Students’ union', 'students union'],
  ['Café', 'cafe'],
  ['Sports centre', 'sports centre'],
  ['Cash machine', 'atm'],
];

/** A map of the student's own campus, with search for buildings and directions. */
export default function Campus() {
  const s = useApp();
  const uni = s.profile.university;
  const insets = useSafeAreaInsets();
  const narrow = useWindowDimensions().width < 360; // small phones: the Directions button goes under the name
  const known = useMemo(() => knownCampus(uni), [uni]);
  const chosen = s.campus && s.campus.university === uni ? s.campus : undefined;
  const home: Place | undefined = chosen ?? known;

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
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  const search = async (q = query) => {
    const text = q.trim();
    if (!text) return;
    Keyboard.dismiss();
    setSearching(true);
    setError('');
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
    setError('');
  };
  const clear = () => {
    setQuery('');
    setResults(null);
    setError('');
    setFocus(null);
  };

  const shown = focus ?? home;
  const bottom = 74 + Math.max(insets.bottom, 14) + space.lg; // clear the floating tab bar

  return (
    <Screen title="Campus" subtitle={uni} scroll={false}>
      {/* Search */}
      <View style={{ paddingHorizontal: space.xl }}>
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

      {/* Map */}
      {/* The map fills the space; on short phones it keeps a usable size and the page scrolls instead. */}
      <ScrollView
        style={{ flex: 1, marginTop: space.md }}
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: space.xl, paddingBottom: bottom, gap: space.sm }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ flex: 1, minHeight: 180, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceAlt }}>
          {shown ? (
            <CampusMap box={shown.box} pin={shown.pin} dark={mode === 'dark'} />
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

          {/* Quick searches, floating on the map. They stop short of the map's zoom buttons on the right. */}
          {home && !focus && !results && !error ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ position: 'absolute', top: space.sm, left: 0, right: 52, flexGrow: 0 }}
              contentContainerStyle={{ paddingHorizontal: space.sm, paddingVertical: 4, gap: space.sm }}
              keyboardShouldPersistTaps="handled"
            >
              {QUICK.map(([label, q]) => (
                <View key={label} style={[{ borderRadius: radius.pill }, shadow as object]}>
                  <Chip
                    label={label}
                    onPress={() => {
                      setQuery(label);
                      search(q);
                    }}
                  />
                </View>
              ))}
            </ScrollView>
          ) : null}

          {/* Search results, over the map */}
          {results?.length || error ? (
            <View pointerEvents="box-none" style={{ position: 'absolute', top: space.sm, left: space.sm, right: space.sm, bottom: space.sm }}>
              {results?.length ? (
                <ScrollView style={[{ flexGrow: 0, borderRadius: radius.lg }, shadow as object]} keyboardShouldPersistTaps="handled">
                  <Group style={{ marginHorizontal: 0 }}>
                    {results.map((p) => (
                      <ListItem
                        key={`${p.name}${p.pin[0]}${p.pin[1]}`}
                        title={p.name}
                        subtitle={p.detail}
                        left={<IconTile icon="location-outline" />}
                        onPress={() => pick(p)}
                      />
                    ))}
                  </Group>
                </ScrollView>
              ) : (
                <View style={[{ backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg }, shadow as object]}>
                  <Text style={type.caption}>{error}</Text>
                </View>
              )}
            </View>
          ) : null}
        </View>

        {/* What's pinned, and how to get there. Under the map, so nothing covers the map or its credits. */}
        {shown ? (
          <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingVertical: space.md, paddingHorizontal: space.lg }}>
            <View style={{ flexDirection: narrow ? 'column' : 'row', alignItems: narrow ? 'stretch' : 'center', gap: space.md }}>
              <View style={{ flex: narrow ? undefined : 1, minWidth: 0 }}>
                <Text style={type.bodyStrong} numberOfLines={2}>
                  {shown.name}
                </Text>
                <Text style={[type.caption, { marginTop: 2 }]} numberOfLines={1}>
                  {focus ? focus.detail || 'Pinned on the map' : 'Your campus'}
                </Text>
              </View>
              <Button label="Directions" icon="navigate" small variant="accent" onPress={() => Linking.openURL(directionsUrl(shown))} />
            </View>
            {focus ? (
              <Row gap={space.lg} style={{ marginTop: space.sm + 2, flexWrap: 'wrap', rowGap: space.sm }}>
                {home ? (
                  <Pressable onPress={() => setFocus(null)} hitSlop={8} accessibilityRole="button">
                    <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>‹ Back to campus</Text>
                  </Pressable>
                ) : null}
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
              </Row>
            ) : chosen && known ? (
              <Pressable onPress={() => actions.setCampus(undefined)} hitSlop={8} style={{ marginTop: space.md, alignSelf: 'flex-start' }} accessibilityRole="button">
                <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>Use the main campus</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
