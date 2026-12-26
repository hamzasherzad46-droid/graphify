import { AtkinsonHyperlegibleNext_400Regular } from '@expo-google-fonts/atkinson-hyperlegible-next/400Regular';
import { AtkinsonHyperlegibleNext_600SemiBold } from '@expo-google-fonts/atkinson-hyperlegible-next/600SemiBold';
import { AtkinsonHyperlegibleNext_800ExtraBold } from '@expo-google-fonts/atkinson-hyperlegible-next/800ExtraBold';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { type ComponentType, useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { backUpQuietly } from './src/lib/backup';
import { cleanPhotos } from './src/lib/photos';
import { checkSubscription } from './src/lib/purchase';
import { nav, type Routes } from './src/nav/nav';
import { SCREENS } from './src/nav/screens';
import { refreshAlerts } from './src/state/alerts';
import { getState, load, saveNow } from './src/state/store';
import { BottomBar } from './src/ui/bottomBar';
import { DialogHost } from './src/ui/dialog';
import { StuckWatch } from './src/ui/stuckWatch';
import { colour } from './src/ui/theme';
import { preparePreviewListening } from './src/voice/listen';
import { preparePreviewVoice, stopSpeaking } from './src/voice/speak';

void SplashScreen.preventAutoHideAsync();

const Stack = createNativeStackNavigator<Routes>();

/** Turns `route.params` into props, so screens don't need to know about navigation. */
const asRoute = (Screen: ComponentType<object>) =>
  function RouteScreen({ route }: NativeStackScreenProps<Routes>) {
    return <Screen {...route.params} />;
  };

const ROUTES = (Object.keys(SCREENS) as (keyof Routes)[]).map((name) => ({
  name,
  component: asRoute(SCREENS[name] as ComponentType<object>),
}));

const start = async () => {
  await Promise.all([load(), preparePreviewVoice(), preparePreviewListening()]);
  const { notes, people } = getState();
  cleanPhotos([...notes, ...people].map((item) => item.photo));
  void checkSubscription();
  void refreshAlerts();
};

export default function App() {
  const [fontsReady, fontProblem] = useFonts({
    AtkinsonHyperlegibleNext_400Regular,
    AtkinsonHyperlegibleNext_600SemiBold,
    AtkinsonHyperlegibleNext_800ExtraBold,
  });
  const [started, setStarted] = useState(false);
  const ready = started && (fontsReady || fontProblem !== null);

  useEffect(() => {
    void start().finally(() => setStarted(true));
    const watching = AppState.addEventListener('change', (to) => {
      if (to === 'active') return;
      stopSpeaking();
      void saveNow().then(backUpQuietly);
    });
    return () => watching.remove();
  }, []);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return <View style={styles.fill} />;

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <NavigationContainer ref={nav} documentTitle={{ enabled: false }}>
        <StuckWatch>
          <View style={styles.fill}>
            <Stack.Navigator
              initialRouteName={getState().setupDone ? 'Today' : 'Setup'}
              screenOptions={{
                headerShown: false,
                animation: 'none',
                contentStyle: { backgroundColor: colour.page },
              }}
            >
              {ROUTES.map(({ name, component }) => (
                <Stack.Screen key={name} name={name} component={component} />
              ))}
            </Stack.Navigator>
            <DialogHost />
          </View>
          <BottomBar />
        </StuckWatch>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1, backgroundColor: colour.page } });
