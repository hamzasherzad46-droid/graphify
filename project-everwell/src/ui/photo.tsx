import { useEffect, useState } from 'react';
import { Image, type ImageSourcePropType, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { PHOTO_CREDITS } from '../content/photos';
import { photoUri } from '../lib/photos';
import { Txt } from './text';
import { colour, MARGIN, RADIUS, RADIUS_SMALL, WIDTH } from './theme';

export type PhotoName = keyof typeof PHOTO_CREDITS;

interface PhotoInfo {
  source: number;
  alt: string;
  /** Width divided by height. */
  shape: number;
  /** How far down the faces are, from 0 at the top to 1 at the bottom. Kept in view when it's cropped. */
  face: number;
}

/** Real photographs only. Never drawings, and never pictures made by AI. */
export const PHOTOS = {
  walking: {
    source: require('../../assets/photos/walking.jpg'),
    shape: 780 / 400,
    face: 0.1,
    alt: 'Two older men walking and talking together outdoors',
  },
  park: {
    source: require('../../assets/photos/park.jpg'),
    shape: 780 / 300,
    face: 0.3,
    alt: 'An older woman out walking in a park',
  },
  liftOneFoot: {
    source: require('../../assets/photos/one-foot.jpg'),
    shape: 780 / 520,
    face: 0.03,
    alt: 'An older woman standing on one leg, holding the back of a chair',
  },
  garden: {
    source: require('../../assets/photos/garden.jpg'),
    shape: 780 / 319,
    face: 0.05,
    alt: 'An older woman in a garden, talking on her phone',
  },
  tablet: {
    source: require('../../assets/photos/tablet.jpg'),
    shape: 780 / 379,
    face: 0.15,
    alt: 'An older woman using a tablet computer',
  },
} as const satisfies Record<PhotoName, PhotoInfo>;

interface FramedProps {
  source: ImageSourcePropType;
  label: string;
  shape: number;
  face: number;
  height: number;
  flush?: boolean;
}

/** Fills the frame and crops from the bottom before the top, so people keep their heads. */
const Framed = ({ source, label, shape, face, height: asked, flush }: FramedProps) => {
  const window = useWindowDimensions();
  const [width, setWidth] = useState(Math.min(window.width, WIDTH) - MARGIN * 2);
  // A tablet or a computer has room for more of the picture.
  const height = width > 480 && asked >= 200 ? Math.max(asked, Math.round(width * 0.44)) : asked;
  const across = Math.max(width, height * shape);
  const down = across / shape;
  return (
    <View
      style={[{ height, overflow: 'hidden' }, flush ? null : styles.card]}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      <Image
        source={source}
        accessibilityLabel={label}
        alt={label}
        style={{ width: across, height: down, marginLeft: (width - across) / 2, marginTop: (height - down) * face }}
      />
    </View>
  );
};

/** `flush` leaves the corners square, for the top of a card that rounds them itself. */
export const Photo = ({ name, height, flush = false }: { name: PhotoName; height: number; flush?: boolean }) => {
  const { source, alt, shape, face } = PHOTOS[name];
  return <Framed source={source} label={alt} shape={shape} face={face} height={height} flush={flush} />;
};

const TALLEST = 320;

/** A photo someone took themselves. The preview's made-up people use the photos in the app. */
export const OwnPhoto = ({ kept, label, height = 220, flush }: { kept: string; label: string; height?: number; flush?: boolean }) => {
  const example = kept.startsWith('example:') ? PHOTOS[kept.slice(8) as PhotoName] : null;
  const uri = example ? null : photoUri(kept);
  const [shape, setShape] = useState<number>(example?.shape ?? 4 / 3);
  useEffect(() => {
    if (!uri) return;
    let here = true;
    Image.getSize(uri, (across, down) => {
      if (here && across > 0 && down > 0) setShape(across / down);
    }, () => {});
    return () => {
      here = false;
    };
  }, [uri]);
  return (
    <Framed
      source={example ? example.source : { uri: uri! }}
      label={label}
      shape={shape}
      face={example?.face ?? 0.25}
      // Phones are usually held upright for a photo of a person, so those get a taller frame.
      height={shape <= 1.1 ? Math.max(height, TALLEST) : height}
      flush={flush}
    />
  );
};

/** A face in a circle, for a row of people. */
export const RoundPhoto = ({ kept, label, size }: { kept: string; label: string; size: number }) => {
  const example = kept.startsWith('example:') ? PHOTOS[kept.slice(8) as PhotoName] : null;
  return (
    <Image
      source={example ? example.source : { uri: photoUri(kept)! }}
      alt={label}
      accessibilityLabel={label || undefined}
      resizeMode="cover"
      style={{ width: size, height: size, borderRadius: size / 2 }}
    />
  );
};

const styles = StyleSheet.create({
  card: { borderRadius: RADIUS },
});
