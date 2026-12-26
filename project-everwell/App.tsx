import { GoogleSansFlex_400Regular } from '@expo-google-fonts/google-sans-flex/400Regular';
import { GoogleSansFlex_500Medium } from '@expo-google-fonts/google-sans-flex/500Medium';
import { GoogleSansFlex_600SemiBold } from '@expo-google-fonts/google-sans-flex/600SemiBold';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { type ComponentType, useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { keepAlarms } from './src/lib/alarms';
import { backUpQuietly } from './src/lib/backup';
import { cleanPhotos } from './src/lib/photos';
import { checkSubscription } from './src/lib/purchase';
import { nav, openTab, type Routes } from './src/nav/nav';
import { SCREENS } from './src/nav/screens';
import { refreshAlerts } from './src/state/alerts';
import { getState, load, saveNow } from './src/state/store';
import { BottomBar } from './src/ui/bottomBar';
import { DialogHost } from './src/ui/dialog';
import { DueWatch } from './src/ui/dueWatch';
import { StuckWatch } from './src/ui/stuckWatch';
import { colour } from './src/ui/theme';
import { TopBar } from './src/ui/topBar';
import { preparePreviewListening } from './src/voice/listen';
import { chooseVoice, preparePreviewVoice, stopSpeaking } from './src/voice/speak';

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
  void chooseVoice();
  await Promise.all([load(), preparePreviewVoice(), preparePreviewListening()]);
  const { notes, people } = getState();
  cleanPhotos([...notes, ...people].map((item) => item.photo));
  void checkSubscription();
  void refreshAlerts();
};

export default function App() {
  const [fontsReady, fontProblem] = useFonts({
    GoogleSansFlex_400Regular,
    GoogleSansFlex_500Medium,
    GoogleSansFlex_600SemiBold,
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

  useEffect(() => (ready ? keepAlarms(() => openTab('Reminders')) : undefined), [ready]);

  if (!ready) return <View style={styles.fill} />;

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <NavigationContainer ref={nav} documentTitle={{ enabled: false }}>
        <StuckWatch>
          <TopBar />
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
            <DueWatch />
          </View>
          <BottomBar />
        </StuckWatch>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1, backgroundColor: colour.page } });
