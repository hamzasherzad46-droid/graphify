import { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AudioQuality, IOSOutputFormat, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, Input, PressableScale, Pulse, Row, SheetHeader } from '@/components/ui';
import { actions, saveNow, useApp } from '@/store';
import { showToast } from '@/lib/toast';
import { ai, aiReady } from '@/ai';
import { buildStudySet } from '@/lib/study';
import { colors, space, type } from '@/lib/theme';
import { fmtDuration } from '@/lib/date';

/**
 * Speech, not music: mono and a low bit rate keep an hour's lecture to about 11 MB, so it uploads
 * quickly for transcription and fits the 25 MB limit for lectures up to about two hours.
 */
const SPEECH = {
  extension: '.m4a',
  sampleRate: 22050,
  numberOfChannels: 1,
  bitRate: 24000,
  android: { outputFormat: 'mpeg4' as const, audioEncoder: 'aac' as const },
  ios: { outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.MEDIUM, linearPCMBitDepth: 16, linearPCMIsBigEndian: false, linearPCMIsFloat: false },
  web: { mimeType: 'audio/webm', bitsPerSecond: 24000 },
};

/** Browser live captions (Chrome/Edge/Safari) for the web build; native uses server transcription. */
function useWebSpeech(onText: (finalText: string, interim: string) => void) {
  const rec = useRef<any>(null);
  const supported = Platform.OS === 'web' && typeof window !== 'undefined' && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  const start = () => {
    if (!supported) return;
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.lang = 'en-GB';
    let finalText = '';
    r.onresult = (e: any) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText += t.trim().replace(/^./, (c: string) => c.toUpperCase()) + '. ';
        else interim += t;
      }
      onText(finalText, interim);
    };
    r.onend = () => {
      if (rec.current === r) r.start(); // keep listening through pauses
    };
    rec.current = r;
    r.start();
  };
  const stop = () => {
    const r = rec.current;
    rec.current = null;
    r?.stop();
  };
  return { supported, start, stop };
}

function Waveform({ active }: { active: boolean }) {
  const bars = useRef(Array.from({ length: 28 }, () => new Animated.Value(0.2))).current;
  useEffect(() => {
    if (!active) {
      bars.forEach((b) => b.setValue(0.2));
      return;
    }
    const loops = bars.map((b, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(b, { toValue: 0.3 + Math.random() * 0.7, duration: 260 + ((i * 37) % 200), easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
          Animated.timing(b, { toValue: 0.15 + Math.random() * 0.3, duration: 260 + ((i * 53) % 200), easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [active, bars]);
  return (
    <Row gap={4} style={{ height: 64, justifyContent: 'center' }}>
      {bars.map((b, i) => (
        <Animated.View
          key={i}
          style={{
            width: 4,
            borderRadius: 2,
            backgroundColor: active ? colors.lavender : 'rgba(255,255,255,0.2)',
            height: b.interpolate({ inputRange: [0, 1], outputRange: [4, 64] }),
          }}
        />
      ))}
    </Row>
  );
}

export default function Record() {
  const s = useApp();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ moduleId?: string; title?: string }>();
  const recorder = useAudioRecorder(SPEECH);
  const status = useAudioRecorderState(recorder, 500);
  const [moduleId, setModuleId] = useState(params.moduleId || s.modules[0]?.id || 'mod_other');
  const [title, setTitle] = useState(params.title || '');
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [phase, setPhase] = useState<'idle' | 'recording' | 'paused' | 'processing'>('idle');
  const [elapsed, setElapsed] = useState(0);
  /** What saving is doing right now, shown on the recorder and the button. */
  const [stage, setStage] = useState('');
  const speech = useWebSpeech((f, i) => {
    setTranscript(f);
    setInterim(i);
  });

  useEffect(() => {
    if (status.durationMillis) setElapsed(Math.floor(status.durationMillis / 1000));
  }, [status.durationMillis]);

  const start = async () => {
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Microphone needed', 'Allow microphone access in Settings to record lectures. You can still paste notes instead.');
        return;
      }
      // Keeps recording when the screen locks or you switch apps, like Voice Memos.
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true, allowsBackgroundRecording: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      speech.start();
      setPhase('recording');
    } catch (e) {
      console.warn(e);
      Alert.alert('Could not start recording', 'You can type or paste your lecture notes below instead.');
    }
  };

  const pause = () => {
    if (phase === 'recording') {
      recorder.pause();
      speech.stop();
      setPhase('paused');
    } else {
      recorder.record();
      speech.start();
      setPhase('recording');
    }
  };

  /**
   * Stop, then do the whole study set in one go: transcript → summary → flashcards and quiz.
   * The student lands on the lecture with everything ready and one clear next step.
   */
  const finish = async () => {
    // A second tap while saving would save the lecture twice.
    if (phase === 'processing') return;
    setPhase('processing');
    let uri: string | null = null;
    if (status.isRecording || phase === 'paused') {
      speech.stop();
      try {
        await recorder.stop();
        uri = recorder.uri;
      } catch (e) {
        console.warn(e);
      }
    }
    const live = (transcript + ' ' + interim).trim();
    const m = s.modules.find((x) => x.id === moduleId);
    const lectureTitle = title.trim() || `${m?.name || 'Lecture'} — ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
    // Saved straight away, so nothing is lost if transcription takes a while or the app closes.
    const id = actions.addLecture({ moduleId, title: lectureTitle, date: new Date().toISOString(), durationSec: elapsed, audioUri: uri || undefined, transcript: live });
    await saveNow();
    let text = live;
    let transcribeFailed = false;
    if (uri && aiReady()) {
      // Long recordings take about a quarter of their length to transcribe.
      const mins = Math.max(1, Math.round((elapsed * 0.25) / 60));
      setStage(elapsed > 300 ? `Transcribing… about ${mins} min. Keep UniCircle open.` : 'Transcribing…');
      const t = await ai.transcribe(uri, Math.max(1, elapsed));
      if (t?.text) {
        // On a phone the box holds the student's own notes; on the web it holds live captions, which the transcript replaces.
        const notes = speech.supported ? '' : live;
        text = notes ? `${t.text}\n\nYour notes: ${notes}` : t.text;
        actions.updateLecture(id, (l) => ({ ...l, transcript: text, segments: t.segments }));
      } else transcribeFailed = !live;
    }
    let made: { deckId?: string; quizId?: string } = {};
    let summarised = false;
    if (text) {
      setStage('Summarising…');
      const summary = await ai.summarise(text, lectureTitle);
      actions.updateLecture(id, (l) => ({ ...l, summary }));
      summarised = true;
      setStage('Making flashcards & quiz…');
      made = await buildStudySet(id);
    }
    showToast({
      title: made.deckId ? 'Study set ready' : 'Lecture saved',
      body: made.deckId
        ? 'Summary, flashcards and a quiz, all from this lecture.'
        : summarised
          ? 'Your summary and key points are ready.'
          : transcribeFailed
            ? 'Your recording is saved. You can try transcribing it again from the lecture.'
            : 'Add notes any time to get a summary.',
    });
    router.replace({ pathname: '/lecture/[id]', params: { id, ...(made.deckId ? { fresh: '1' } : {}) } });
  };

  const recording = phase === 'recording';
  const canSave = phase !== 'idle' || transcript.trim().length > 30;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Record lecture" onClose={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: insets.bottom + 48 }} keyboardShouldPersistTaps="handled">
        <Input label="Title" placeholder="e.g. Week 6 — Attention" value={title} onChangeText={setTitle} />
        <Text style={[type.micro, { marginBottom: 8 }]}>Module</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {s.modules.map((m) => (
            <Chip key={m.id} label={m.name} color={m.color} active={moduleId === m.id} onPress={() => setModuleId(m.id)} />
          ))}
          <Chip label="+ New module" onPress={() => router.push({ pathname: '/add', params: { type: 'module' } })} />
        </ScrollView>

        <View style={{ backgroundColor: colors.navy, borderRadius: 28, padding: space.xl, marginTop: space.xl, alignItems: 'center' }}>
          <Row gap={8}>
            {recording ? <Pulse color="#FF5A6E" /> : <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.3)' }} />}
            <Text style={{ color: colors.lavender, fontWeight: '700', fontSize: 14 }}>
              {phase === 'idle' ? 'Ready' : phase === 'paused' ? 'Paused' : phase === 'processing' ? stage || 'Saving…' : 'Recording'}
            </Text>
          </Row>
          <Text style={{ color: colors.white, fontSize: 52, fontWeight: '800', letterSpacing: -1.5, marginTop: space.sm, fontVariant: ['tabular-nums'] }}>
            {fmtDuration(elapsed)}
          </Text>
          <Waveform active={recording} />
          <Row gap={space.xl} style={{ marginTop: space.lg }}>
            {phase !== 'idle' && phase !== 'processing' && (
              <PressableScale
                onPress={pause}
                style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' }}
                accessibilityLabel={recording ? 'Pause' : 'Resume'}
              >
                <Ionicons name={recording ? 'pause' : 'play'} size={22} color={colors.white} />
              </PressableScale>
            )}
            <PressableScale
              onPress={phase === 'idle' ? start : finish}
              style={{
                width: 76,
                height: 76,
                borderRadius: 38,
                backgroundColor: phase === 'idle' ? '#FF5A6E' : colors.white,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 5,
                borderColor: 'rgba(255,255,255,0.18)',
              }}
              accessibilityLabel={phase === 'idle' ? 'Start recording' : 'Stop and save'}
            >
              <Ionicons name={phase === 'idle' ? 'mic' : 'stop'} size={30} color={phase === 'idle' ? colors.white : '#0E1A3A'} />
            </PressableScale>
          </Row>
        </View>

        <Text style={[type.micro, { marginTop: space.xl, marginBottom: 8 }]}>{speech.supported ? 'Live transcript' : 'Transcript & notes'}</Text>
        <TextInput
          value={transcript + (interim ? interim : '')}
          onChangeText={(t) => {
            setTranscript(t);
            setInterim('');
          }}
          multiline
          placeholder={
            speech.supported
              ? 'Your words appear here as the lecturer speaks. You can edit at any time.'
              : aiReady()
                ? 'Recordings are transcribed by UniCircle AI when you save. You can also type notes here.'
                : 'Type or paste your notes here and they’ll be summarised. Recordings are transcribed when UniCircle AI is on.'
          }
          placeholderTextColor={colors.textFaint}
          style={{
            minHeight: 160,
            backgroundColor: colors.surface,
            borderRadius: 18,
            borderWidth: 1,
            borderColor: colors.border,
            padding: space.lg,
            fontSize: 16,
            lineHeight: 22,
            color: colors.text,
            textAlignVertical: 'top',
          }}
        />
        <Button
          label={phase === 'processing' ? stage || 'Saving…' : 'Save & make study set'}
          icon="sparkles"
          loading={phase === 'processing'}
          disabled={!canSave}
          onPress={finish}
          style={{ marginTop: space.xl }}
        />
        <Text style={[type.caption, { textAlign: 'center', marginTop: space.md }]}>
          You’ll get a summary, flashcards and a quiz. Always check your university’s policy and ask permission before recording a lecture.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
