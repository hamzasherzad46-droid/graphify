import { StyleSheet, View } from 'react-native';
import CampusMap, { type CampusMapProps } from './campus-map';

/** In the phone app the map runs in a web view that fills its card. */
export default function CampusMapView(props: CampusMapProps) {
  return (
    <View style={StyleSheet.absoluteFill}>
      <CampusMap
        {...props}
        dom={{ style: { flex: 1 }, containerStyle: { flex: 1 }, scrollEnabled: false, bounces: false, overScrollMode: 'never', showsVerticalScrollIndicator: false }}
      />
    </View>
  );
}
