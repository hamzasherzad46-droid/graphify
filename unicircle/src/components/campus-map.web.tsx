import { createElement } from 'react';
import { View } from 'react-native';
import { mapUrl, type Box } from '@/lib/campus';

/** The campus map on the web: OpenStreetMap's own embeddable map. Dark mode darkens it to match. */
export function CampusMap({ box, pin, dark }: { box: Box; pin: [number, number]; dark?: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      {createElement('iframe', {
        key: mapUrl(box, pin),
        src: mapUrl(box, pin),
        title: 'Campus map',
        style: {
          border: 0,
          width: '100%',
          height: '100%',
          display: 'block',
          filter: dark ? 'invert(0.9) hue-rotate(180deg) brightness(0.95) contrast(0.9)' : undefined,
        },
        allowFullScreen: false,
        referrerPolicy: 'strict-origin-when-cross-origin',
      })}
    </View>
  );
}
