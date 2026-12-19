/**
 * Download my data (UK GDPR right of access): what's on this phone plus what our server holds, as
 * one JSON file. The sign-in token isn't included, and a profile photo stays out because it's a
 * large image that's already on this phone.
 */
import { Platform, Share } from 'react-native';
import { getState } from '@/store';
import { exportServerData } from '@/lib/social';

export async function buildExport() {
  const s = getState();
  let server: unknown = null;
  let serverNote: string | undefined;
  try {
    server = await exportServerData();
  } catch {
    serverNote = 'Our server couldn’t be reached, so this copy only has what’s on this phone. Try again when you’re online for the rest.';
  }
  const { photo, ...profile } = s.profile;
  return {
    app: 'UniCircle',
    exported: new Date().toISOString(),
    ...(serverNote ? { note: serverNote } : {}),
    onThisPhone: {
      profile: { ...profile, photo: photo ? 'On this phone, not included in this file' : 'None' },
      modules: s.modules,
      timetable: s.sessions,
      calendarLink: s.calendarUrl || null,
      coursework: s.assignments,
      lectures: s.lectures,
      flashcards: s.decks,
      quizzes: s.quizzes,
      exams: s.exams,
      focusSessions: s.focus || [],
      mockExams: s.mocks || [],
      assistantChat: s.assistant,
      reminders: s.reminders,
      money: s.money,
      flatmateProfile: s.myFlatmate || null,
      campus: s.campus || null,
      reportsYouMade: s.reports || [],
      settings: { appearance: s.appearance || 'system' },
      studyStreak: s.studyStreak,
    },
    onOurServer: server,
  };
}

/** Saves the file (web) or opens the share sheet so it can be saved or sent (phone). */
export async function downloadMyData(): Promise<void> {
  const data = await buildExport();
  const json = JSON.stringify(data, null, 2);
  const name = `unicircle-data-${new Date().toISOString().slice(0, 10)}.json`;
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return;
  }
  await Share.share({ title: name, message: json });
}
