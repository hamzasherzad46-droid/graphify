import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { clockTime, dayKey } from '../lib/dates';
import { dayFor, isDone, moment } from '../rules/reminders';
import { tickNote } from '../state/actions';
import { getLive, showDialog } from '../state/live';
import { getState } from '../state/store';

/** While the app is open, a reminder comes up on whatever screen someone is on. */
export const DueWatch = () => {
  const checked = useRef(Date.now());
  useEffect(() => {
    const look = () => {
      // Waits its turn if something else is being asked.
      if (getLive().dialog || AppState.currentState !== 'active') return;
      const now = new Date();
      const due = getState().notes.find((note) => {
        if (!note.when || isDone(note, now) || dayFor(note.when, now) !== dayKey(now)) return false;
        const at = moment(dayKey(now), note.when.time).getTime();
        return at > checked.current && at <= now.getTime();
      });
      if (!due) {
        checked.current = now.getTime();
        return;
      }
      checked.current = moment(dayKey(now), due.when!.time).getTime();
      showDialog({
        title: due.text,
        text: `It’s ${clockTime(now).said}.`,
        actions: [
          { label: 'Done', onPress: () => tickNote(due.id) },
          { label: 'Not yet', kind: 'secondary' },
        ],
      });
    };
    const timer = setInterval(look, 1000);
    return () => clearInterval(timer);
  }, []);
  return null;
};
