import { Image, StyleSheet, View } from 'react-native';
import { photoUri } from '../lib/photos';
import { Txt } from './text';
import { colour, MARGIN, RADIUS } from './theme';

/** Real photographs only. Never drawings, and never pictures made by AI. */
export const PHOTOS = {
  walking: {
    source: require('../../assets/photos/walking.jpg'),
    alt: 'Two older men walking and talking together outdoors',
  },
  park: {
    source: require('../../assets/photos/park.jpg'),
    alt: 'An older woman out walking in a park',
  },
  liftOneFoot: {
    source: require('../../assets/photos/one-foot.jpg'),
    alt: 'An older woman standing on one leg, holding the back of a chair',
  },
  garden: {
    source: require('../../assets/photos/garden.jpg'),
    alt: 'An older woman in a garden, talking on her phone',
  },
  tablet: {
    source: require('../../assets/photos/tablet.jpg'),
    alt: 'An older woman using a tablet computer',
  },
} as const;

export type PhotoName = keyof typeof PHOTOS;

/** Runs to both edges of the screen, past the side margin. */
export const Photo = ({ name, height, wide = true }: { name: PhotoName; height: number; wide?: boolean }) => (
  <Image
    source={PHOTOS[name].source}
    accessibilityLabel={PHOTOS[name].alt}
    alt={PHOTOS[name].alt}
    resizeMode="cover"
    style={[{ height, width: 'auto' }, wide ? styles.wide : styles.card]}
  />
);

/** A photo someone took themselves. The preview's made-up people use the photos in the app. */
export const OwnPhoto = ({ kept, label, height = 220 }: { kept: string; label: string; height?: number }) => (
  <Image
    source={kept.startsWith('example:') ? PHOTOS[kept.slice(8) as PhotoName].source : { uri: photoUri(kept) }}
    accessibilityLabel={label}
    alt={label}
    resizeMode="cover"
    style={[{ height, width: 'auto' }, styles.card]}
  />
);

/** Says plainly that a real photo is still to come, instead of showing one that doesn't match. */
export const PhotoNeeded = ({ of }: { of: string }) => (
  <View style={styles.needed}>
    <Txt kind="meta" centre>
      Photo needed
    </Txt>
    <Txt centre>{of}</Txt>
  </View>
);

const styles = StyleSheet.create({
  wide: { marginHorizontal: -MARGIN },
  card: { borderRadius: RADIUS },
  needed: {
    marginHorizontal: -MARGIN,
    minHeight: 150,
    padding: MARGIN,
    gap: 4,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colour.bar,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colour.rule,
  },
});
