import { Alert, Platform } from 'react-native';

/** Ask before doing something that can't easily be undone. */
export function confirm(title: string, body: string, action: string, go: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${body}`)) go();
  } else Alert.alert(title, body, [{ text: 'Cancel', style: 'cancel' }, { text: action, style: 'destructive', onPress: go }]);
}
