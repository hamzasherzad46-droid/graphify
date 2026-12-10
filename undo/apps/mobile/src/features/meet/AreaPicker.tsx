import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { OSM_COPYRIGHT_URL, type PlaceDto, type PlaceInput, type PlaceSearchDto } from '@undo/shared';
import { errorMessage, get } from '../../lib/api';
import { useMe, useSession } from '../../lib/session';
import { Button, Chip, ChipRow, Field, Text } from '../../ui/components';
import { spacing, useColors } from '../../ui/theme';

/**
 * Choosing an area: near you (your profile location, rounded to about 1 km), or an area found by
 * name. The search runs only when you tap Search (OpenStreetMap's rules: no searching as you type).
 */
export function AreaPicker({
  value,
  onChange,
  allowNearMe = true,
  error,
}: {
  /** null: near me. */
  value: PlaceInput | null;
  onChange: (place: PlaceInput | null) => void;
  allowNearMe?: boolean;
  error?: string;
}) {
  const c = useColors();
  const me = useMe();
  const { capabilities } = useSession();
  const canSearch = !!capabilities?.features.placeSearch;
  const nearMe = allowNearMe && !!me.profile?.hasLocation;
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceDto[] | null>(null);
  const [attribution, setAttribution] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  async function search() {
    setBusy(true);
    setSearchError(null);
    try {
      const res = await get<PlaceSearchDto>(`/v1/places?q=${encodeURIComponent(query.trim())}`);
      setResults(res.places);
      setAttribution(res.attribution);
    } catch (err) {
      setSearchError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: spacing.xs }}>
      <ChipRow>
        {nearMe ? <Chip label="Near me" selected={value === null} onPress={() => onChange(null)} testID="area-near-me" /> : null}
        {value ? <Chip label={value.label} selected onPress={() => undefined} /> : null}
      </ChipRow>
      {!nearMe && !value ? (
        <Text variant="secondary" muted>
          {canSearch
            ? 'Search for the area by name.'
            : 'Share your location in your profile (Edit profile) to use the area near you.'}
        </Text>
      ) : null}
      {canSearch ? (
        <>
          <View style={{ flexDirection: 'row', gap: spacing.xs, alignItems: 'flex-start', marginTop: spacing.xs }}>
            <View style={{ flex: 1 }}>
              <Field
                label="Find an area"
                value={query}
                onChangeText={setQuery}
                placeholder="A neighbourhood or town"
                maxLength={100}
                returnKeyType="search"
                onSubmitEditing={() => query.trim().length >= 2 && void search()}
                error={searchError ?? error}
                testID="area-query"
              />
            </View>
            <Button
              label="Search"
              kind="secondary"
              onPress={() => void search()}
              loading={busy}
              disabled={query.trim().length < 2}
              style={{ marginTop: 22, paddingHorizontal: spacing.md }}
              testID="area-search"
            />
          </View>
          {results ? (
            results.length === 0 ? (
              <Text variant="secondary" muted>
                No areas found. Try another name.
              </Text>
            ) : (
              <View style={{ gap: spacing.xxs }}>
                {results.map((p) => (
                  <Pressable
                    key={`${p.label}-${p.lat}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Choose ${p.label}`}
                    onPress={() => {
                      onChange({ label: p.label, lat: p.lat, lng: p.lng });
                      setResults(null);
                      setQuery('');
                    }}
                    style={({ pressed }) => ({
                      paddingVertical: spacing.sm,
                      borderBottomWidth: 1,
                      borderBottomColor: c.border,
                      opacity: pressed ? 0.7 : 1,
                    })}
                    testID="area-result"
                  >
                    <Text>{p.label}</Text>
                  </Pressable>
                ))}
                {attribution ? <OsmCredit text={attribution} /> : null}
              </View>
            )
          ) : null}
        </>
      ) : !nearMe && error ? (
        <Text variant="caption" color={c.danger} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** "© OpenStreetMap contributors (ODbL)", linking to the licence, as OpenStreetMap asks. */
export function OsmCredit({ text = '© OpenStreetMap contributors (ODbL)' }: { text?: string }) {
  return (
    <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(OSM_COPYRIGHT_URL)} hitSlop={6}>
      <Text variant="caption" muted style={{ textDecorationLine: 'underline' }}>
        {text}
      </Text>
    </Pressable>
  );
}
