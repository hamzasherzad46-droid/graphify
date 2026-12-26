import { getState, replaceState, restore, setState } from '../state/store';
import { keepable, type State } from '../state/types';
import { hasServer, sessionToken, supabase } from './supabase';

export type CodeKind = 'email_change' | 'email';

/** Words only. Photos stay on the phone. */
export const forBackup = (state: State): Omit<State, 'alerts' | 'backup'> => {
  const { alerts: _alerts, backup: _backup, ...rest } = keepable(state);
  return {
    ...rest,
    notes: rest.notes.map(({ photo: _photo, ...note }) => note),
    people: rest.people.map(({ photo: _photo, ...person }) => person),
  };
};

/** Emails a six-digit code. The kind says whether this address already has a backup. */
export const sendCode = async (email: string): Promise<CodeKind> => {
  await sessionToken();
  const { auth } = supabase();
  const { error } = await auth.updateUser({ email });
  if (!error) return 'email_change';
  if (error.code !== 'email_exists') throw error;
  const second = await auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (second.error) throw second.error;
  return 'email';
};

export const checkCode = async (email: string, token: string, type: CodeKind): Promise<void> => {
  const { error } = await supabase().auth.verifyOtp({ email, token, type });
  if (error) throw error;
};

export const saveBackup = async (): Promise<void> => {
  const { auth } = supabase();
  const user = (await auth.getSession()).data.session?.user;
  if (!user) throw new Error('Not signed in');
  const now = new Date().toISOString();
  const { error } = await supabase()
    .from('backups')
    .upsert({ user_id: user.id, data: forBackup(getState()), updated_at: now });
  if (error) throw error;
  setState((state) => ({ backup: { ...state.backup, on: true, email: user.email ?? null, last: now } }));
};

export const findBackup = async (): Promise<{ data: unknown; updated: string } | null> => {
  const { data, error } = await supabase().from('backups').select('data, updated_at').maybeSingle();
  if (error) throw error;
  return data ? { data: data.data, updated: data.updated_at as string } : null;
};

/** Photos already on this phone are matched back to the notes and people they belong to. */
export const restoreBackup = (found: { data: unknown; updated: string }): void => {
  const now = getState();
  const saved = restore(found.data);
  const photos = new Map([...now.notes, ...now.people].map((item) => [item.id, item.photo]));
  replaceState({
    ...saved,
    notes: saved.notes.map((note) => ({ ...note, photo: photos.get(note.id) })),
    people: saved.people.map((person) => ({ ...person, photo: photos.get(person.id) })),
    alerts: now.alerts,
    backup: { ...now.backup, on: true, last: found.updated },
    setupDone: true,
  });
};

export const stopBackup = async (): Promise<void> => {
  const { error } = await supabase().from('backups').delete().not('user_id', 'is', null);
  if (error) throw error;
  setState({ backup: { on: false, email: null, last: null } });
};

/** Run when the app opens and when it's put away. */
export const backUpQuietly = async (): Promise<void> => {
  if (!hasServer() || !getState().backup.on) return;
  try {
    await saveBackup();
  } catch {
    // Tries again next time.
  }
};

/** Deletes the account and backup first, so a failure is never hidden. */
export const deleteFromServer = async (): Promise<void> => {
  if (!hasServer()) return;
  const { auth } = supabase();
  if (!(await auth.getSession()).data.session) return;
  const { error } = await supabase().rpc('delete_my_account');
  if (error) throw error;
  await auth.signOut({ scope: 'local' });
};

