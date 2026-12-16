import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { mapUrl, type Box } from '@/lib/campus';

const DARKEN = `document.documentElement.style.filter='invert(0.9) hue-rotate(180deg) brightness(0.95) contrast(0.9)';true;`;

/** The campus map in the app: OpenStreetMap's own embeddable map. Dark mode darkens it to match. */
export function CampusMap({ box, pin, dark }: { box: Box; pin: [number, number]; dark?: boolean }) {
  const uri = mapUrl(box, pin);
  return (
    <View style={{ flex: 1 }}>
      <WebView
        key={`${uri}|${dark ? 'd' : 'l'}`}
        source={{ uri }}
        style={{ flex: 1, backgroundColor: 'transparent' }}
        injectedJavaScript={dark ? DARKEN : undefined}
        // Taps on links inside the map open in the browser, not inside the map.
        setSupportMultipleWindows={false}
        originWhitelist={['https://www.openstreetmap.org']}
        allowsBackForwardNavigationGestures={false}
      />
    </View>
  );
}
