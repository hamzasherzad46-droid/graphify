import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Chip, Input, PressableScale, Row, SheetHeader } from '@/components/ui';
import { actions, getState, useApp } from '@/store';
import { ai } from '@/ai';
import { buildStudySet } from '@/lib/study';
import { CalendarError, isLink, stopCalendarSync, syncCalendar } from '@/lib/calendar-sync';
import { colors, radius, space, type } from '@/lib/theme';
import { addDays, DAY_NAMES, DAY_SHORT, startOfDay, weekday } from '@/lib/date';
import { uid } from '@/lib/id';
import { markAdded, showToast } from '@/lib/toast';
import { clashesFor } from '@/lib/clashes';
import { ask, confirm } from '@/lib/confirm';
import type { AssignmentKind, SessionKind } from '@/data/types';

type Kind = 'class' | 'assignment' | 'calendar' | 'module' | 'exam' | 'lecture';

const TITLES: Record<Kind, string> = {
  class: 'Add class',
  assignment: 'Add coursework',
  calendar: 'Sync timetable',
  module: 'Add module',
  exam: 'Add exam',
  lecture: 'Lecture notes',
};

const SESSION_KINDS: SessionKind[] = ['Lecture', 'Seminar', 'Lab', 'Tutorial', 'Workshop'];
const ASSIGNMENT_KINDS: AssignmentKind[] = ['Essay', 'Report', 'Lab report', 'Problem set', 'Presentation', 'Project', 'Dissertation', 'Portfolio'];

/** A tidy list of modules: the name you know first, the code small underneath. */
function ModuleList({ value, onChange, label, optional }: { value: string; onChange: (id: string) => void; label: string; optional?: boolean }) {
  const s = useApp();
  const mods = s.modules.filter((m) => m.id !== 'mod_other');
  const row = (key: string, first: boolean, children: React.ReactNode, onPress: () => void) => (
    <PressableScale
      key={key}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 17, paddingHorizontal: space.lg, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth * 2, borderTopColor: colors.border }}
    >
      {children}
    </PressableScale>
  );
  return (
    <>
      <Text style={[type.micro, { marginBottom: 8 }]}>{label}</Text>
      <View style={{ borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden', marginBottom: space.xl }}>
        {mods.map((m, i) => {
          const on = value === m.id;
          return row(
            m.id,
            i === 0,
            <>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: m.color }} />
              <View style={{ flex: 1 }}>
                <Text style={type.bodyStrong} numberOfLines={2}>
                  {m.name}
                </Text>
              </View>
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  borderWidth: on ? 0 : 1.5,
                  borderColor: colors.textFaint,
                  backgroundColor: on ? colors.blue : 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {on && <Ionicons name="checkmark" size={15} color={colors.white} />}
              </View>
            </>,
            () => onChange(optional && on ? '' : m.id),
          );
        })}
        {row(
          'new',
          mods.length === 0,
          <>
            <Ionicons name="add" size={20} color={colors.blue} />
            <Text style={[type.bodyStrong, { color: colors.blue }]}>New module</Text>
          </>,
          () => router.push({ pathname: '/add', params: { type: 'module' } }),
        )}
      </View>
    </>
  );
}

function ModulePicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return <ModuleList label="Module" value={value} onChange={onChange} />;
}

function DatePicker({ value, onChange, label = 'Date', range = 60 }: { value: Date; onChange: (d: Date) => void; label?: string; range?: number }) {
  const today = startOfDay(new Date());
  return (
    <>
      <Text style={[type.micro, { marginBottom: 8 }]}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginBottom: space.xl }}>
        {Array.from({ length: range }, (_, i) => addDays(today, i)).map((d) => {
          const active = startOfDay(value).getTime() === d.getTime();
          return (
            <PressableScale
              key={d.toISOString()}
              onPress={() => onChange(d)}
              style={{
                width: 58,
                paddingVertical: 10,
                alignItems: 'center',
                borderRadius: radius.md,
                backgroundColor: active ? colors.navy : colors.surface,
                borderWidth: 1,
                borderColor: active ? colors.navy : colors.border,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: '700', color: active ? colors.lavender : colors.textMuted }}>{DAY_SHORT[weekday(d)]}</Text>
              <Text style={{ fontSize: 19, fontWeight: '800', color: active ? colors.white : colors.ink, marginVertical: 1 }}>{d.getDate()}</Text>
              <Text style={{ fontSize: 13, color: active ? colors.lavender : colors.textMuted }}>{d.toLocaleDateString('en-GB', { month: 'short' })}</Text>
            </PressableScale>
          );
        })}
      </ScrollView>
    </>
  );
}

/** Start times offered when adding a class: on the hour, 8am to 7pm. */
const HOURS = Array.from({ length: 12 }, (_, i) => `${String(i + 8).padStart(2, '0')}:00`);

const validTime = (t: string) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(t.trim());
const at = (d: Date, hhmm: string) => {
  const x = new Date(d);
  const [h, m] = hhmm.split(':').map(Number);
  x.setHours(h, m, 0, 0);
  return x.toISOString();
};

export default function Add() {
  const params = useLocalSearchParams<{ type?: Kind; lectureId?: string }>();
  const kind: Kind = (params.type as Kind) || 'class';
  const s = useApp();
  const insets = useSafeAreaInsets();
  const editing = params.lectureId ? s.lectures.find((l) => l.id === params.lectureId) : undefined;

  const [moduleId, setModuleId] = useState(editing?.moduleId || s.modules[0]?.id || 'mod_other');
  const [title, setTitle] = useState(editing?.title || '');
  const [code, setCode] = useState('');
  const [room, setRoom] = useState('');
  const [start, setStart] = useState('09:00');
  const [day, setDay] = useState(Math.min(4, weekday(new Date())));
  const [hours, setHours] = useState(1);
  const [classModule, setClassModule] = useState('');
  const [assignmentKind, setAssignmentKind] = useState<AssignmentKind>('Essay');
  const [date, setDate] = useState(addDays(startOfDay(new Date()), 7));
  const [time, setTime] = useState('12:00');
  const [weight, setWeight] = useState('');
  const [words, setWords] = useState('');
  const [brief, setBrief] = useState('');
  const [url, setUrl] = useState(s.calendarUrl || '');
  const [icsText, setIcsText] = useState('');
  const [topics, setTopics] = useState('');
  const [format, setFormat] = useState('');
  const [notes, setNotes] = useState(editing?.transcript || '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const classEnd = `${String(Math.min(23, Number(start.split(':')[0]) + hours)).padStart(2, '0')}:00`;
  const clash = kind === 'class' ? clashesFor(s, day, start, classEnd) : [];

  const save = async () => {
    setMsg('');
    if (kind === 'module') {
      if (!title.trim()) return setMsg('Give the module a name.');
      const m = actions.addModule(code.trim(), title.trim());
      showToast({ title: 'Module added', body: m.name });
      return router.back();
    }
    if (kind === 'class') {
      if (!title.trim()) return setMsg('Give the class a name.');
      const [h] = start.split(':').map(Number);
      const name = title.trim();
      // Guess the class type from its name; it isn't asked for.
      const guess = SESSION_KINDS.find((k) => name.toLowerCase().includes(k.toLowerCase())) ?? 'Lecture';
      const id = actions.addSession({
        moduleId: classModule || 'mod_other',
        title: name,
        kind: guess,
        day,
        start,
        end: `${String(Math.min(23, h + hours)).padStart(2, '0')}:00`,
        room: room.trim() || 'Room to be confirmed',
        source: 'manual',
      });
      markAdded(id);
      showToast({
        title: clash.length ? 'Class added, with a clash' : 'Class added',
        body: clash.length ? `${name} overlaps ${clash[0].title} on ${DAY_NAMES[day]}s.` : `${name}\n${DAY_NAMES[day]}s at ${start}`,
        action: { label: 'Add another', onPress: () => router.push({ pathname: '/add', params: { type: 'class' } }) },
      });
      return router.canGoBack() ? router.back() : router.replace('/plan');
    }
    if (kind === 'assignment') {
      if (!title.trim() || !validTime(time)) return setMsg('Add a title and a valid deadline time.');
      const id = actions.addAssignment({
        moduleId,
        title: title.trim(),
        kind: assignmentKind,
        due: at(date, time),
        weight: Number(weight) || 0,
        wordCount: Number(words) || undefined,
        brief: brief.trim(),
        milestones: [],
        draft: '',
        submitted: false,
      });
      // Seed a sensible step-by-step plan straight away.
      setBusy(true);
      const a = getState().assignments.find((x) => x.id === id)!;
      const g = await ai.assignment(a, s.modules.find((m) => m.id === moduleId)?.name || '');
      actions.updateAssignment(id, (x) => ({ ...x, milestones: g.plan.map((p) => ({ id: uid('ms'), title: p.title, due: p.due, done: false })) }));
      setBusy(false);
      showToast({ title: 'Coursework added', body: 'Your step-by-step plan is ready.' });
      return router.replace(`/assignment/${id}`);
    }
    if (kind === 'exam') {
      if (!title.trim()) return setMsg('Add an exam title.');
      const list = topics
        .split(/[\n,]/)
        .map((t) => t.trim())
        .filter(Boolean);
      const exam = {
        moduleId,
        title: title.trim(),
        date: at(date, validTime(time) ? time : '09:30'),
        room: room.trim() || 'TBC',
        format: format.trim() || 'Written exam',
        topics: list.map((n) => ({ id: uid('t'), name: n, confidence: 0 })),
        plan: [],
      };
      setBusy(true);
      const tasks = await ai.revisionPlan({ ...exam, id: 'tmp' });
      const id = actions.addExam({ ...exam, plan: tasks.map((t) => ({ ...t, id: uid('rt') })) });
      setBusy(false);
      showToast({ title: 'Exam added', body: 'Your revision plan is ready.' });
      return router.replace(`/exam/${id}`);
    }
    if (kind === 'lecture') {
      if (notes.trim().length < 40) return setMsg('Paste a bit more — at least a few sentences.');
      setBusy(true);
      const lectureTitle = title.trim() || 'Lecture notes';
      // A summary uses part of the month's AI allowance, so only make a new one when the notes changed.
      const changed = !editing || editing.transcript.trim() !== notes.trim();
      const summary = changed || !editing?.summary ? await ai.summarise(notes.trim(), lectureTitle) : editing.summary;
      if (editing) {
        // Timestamps only match the transcript they came with.
        actions.updateLecture(editing.id, (l) => ({ ...l, title: lectureTitle, moduleId, transcript: notes.trim(), summary, segments: changed ? undefined : l.segments }));
        // Fill in a missing deck or quiz; ones already made keep the student's progress.
        await buildStudySet(editing.id);
        setBusy(false);
        return router.back();
      }
      const id = actions.addLecture({ moduleId, title: lectureTitle, date: new Date().toISOString(), durationSec: 0, transcript: notes.trim(), summary });
      const made = await buildStudySet(id);
      setBusy(false);
      showToast({ title: made.deckId ? 'Study set ready' : 'Lecture saved', body: made.deckId ? 'Summary, flashcards and a quiz, all from your notes.' : 'Your summary and key points are ready.' });
      return router.replace({ pathname: '/lecture/[id]', params: { id, ...(made.deckId ? { fresh: '1' } : {}) } });
    }
    if (kind === 'calendar') {
      setBusy(true);
      setMsg('');
      try {
        const r = await syncCalendar(icsText.trim() ? { text: icsText } : { url });
        setBusy(false);
        setMsg(`Imported ${r.total} classes.${isLink(url) && !icsText.trim() ? ' It’ll stay in sync by itself.' : ''}`);
        setTimeout(() => router.back(), 1200);
      } catch (e) {
        setBusy(false);
        setMsg(e instanceof CalendarError ? e.message : 'Couldn’t read that calendar. Check the link is your iCal/ICS feed.');
      }
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title={editing ? 'Edit transcript' : TITLES[kind]} onClose={() => router.back()} closeIcon="close" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: insets.bottom + 48 }} keyboardShouldPersistTaps="handled">
        {kind === 'module' && (
          <>
            <Input label="Module" placeholder="e.g. Organic Chemistry" value={title} onChangeText={setTitle} autoFocus />
            <Input label="Module code (optional)" placeholder="e.g. CHEM1101" value={code} onChangeText={setCode} autoCapitalize="characters" />
            <Text style={[type.caption, { marginTop: -space.md, marginBottom: space.xl }]}>
              The code on your uni timetable. Only used to match classes when you sync it.
            </Text>
          </>
        )}

        {kind === 'class' && (
          <>
            <Input label="Class" placeholder="e.g. Psychology lecture" value={title} onChangeText={setTitle} autoFocus />

            <Text style={[type.micro, { marginBottom: 8 }]}>Day</Text>
            <Row gap={8} style={{ marginBottom: space.xl }}>
              {DAY_SHORT.slice(0, 5).map((d, i) => (
                <PressableScale
                  key={d}
                  onPress={() => setDay(i)}
                  style={{
                    flex: 1,
                    height: 46,
                    justifyContent: 'center',
                    borderRadius: radius.pill,
                    alignItems: 'center',
                    backgroundColor: day === i ? colors.navy : colors.surface,
                    borderWidth: 1,
                    borderColor: day === i ? colors.navy : colors.border,
                  }}
                >
                  <Text style={{ fontSize: 15, fontWeight: '700', color: day === i ? colors.white : colors.ink }}>{d}</Text>
                </PressableScale>
              ))}
            </Row>

            <Text style={[type.micro, { marginBottom: 8 }]}>Starts at</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginBottom: space.xl }}>
              {HOURS.map((h) => (
                <Chip key={h} label={h} active={start === h} onPress={() => setStart(h)} />
              ))}
            </ScrollView>

            <Text style={[type.micro, { marginBottom: 8 }]}>How long</Text>
            <Row gap={8} style={{ marginBottom: space.xl }}>
              {[1, 2, 3].map((n) => (
                <Chip key={n} label={n === 1 ? '1 hour' : `${n} hours`} active={hours === n} onPress={() => setHours(n)} />
              ))}
            </Row>

            <Input label="Room (optional)" placeholder="e.g. Lecture Theatre 2" value={room} onChangeText={setRoom} />

            <ModuleList label="Module (optional)" optional value={classModule} onChange={setClassModule} />

            {clash.length ? (
              <Row gap={space.sm} style={{ alignItems: 'flex-start', marginTop: space.md }}>
                <Ionicons name="warning-outline" size={18} color={colors.warning} style={{ marginTop: 1 }} />
                <Text style={[type.caption, { flex: 1, color: colors.text }]}>
                  This overlaps {clash.map((c) => `${c.title} (${c.start}–${c.end})`).join(' and ')} on {DAY_NAMES[day]}s. You can still save it.
                </Text>
              </Row>
            ) : null}
          </>
        )}

        {kind === 'assignment' && (
          <>
            <ModulePicker value={moduleId} onChange={setModuleId} />
            <Input label="Title" placeholder="e.g. Critical review essay" value={title} onChangeText={setTitle} />
            <Text style={[type.micro, { marginBottom: 8 }]}>Type</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: space.xl }}>
              {ASSIGNMENT_KINDS.map((k) => (
                <Chip key={k} label={k} active={assignmentKind === k} onPress={() => setAssignmentKind(k)} />
              ))}
            </View>
            <DatePicker label="Deadline" value={date} onChange={setDate} range={120} />
            <Row gap={space.md}>
              <View style={{ flex: 1 }}>
                <Input label="Time" value={time} onChangeText={setTime} placeholder="12:00" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Weight %" value={weight} onChangeText={setWeight} keyboardType="number-pad" placeholder="40" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Words" value={words} onChangeText={setWords} keyboardType="number-pad" placeholder="2000" />
              </View>
            </Row>
            <Input label="Brief" placeholder="Paste the assignment brief or question" value={brief} onChangeText={setBrief} multiline />
          </>
        )}

        {kind === 'exam' && (
          <>
            <ModulePicker value={moduleId} onChange={setModuleId} />
            <Input label="Exam" placeholder="e.g. Semester 1 exam" value={title} onChangeText={setTitle} />
            <DatePicker label="Exam date" value={date} onChange={setDate} range={180} />
            <Row gap={space.md}>
              <View style={{ flex: 1 }}>
                <Input label="Time" value={time} onChangeText={setTime} placeholder="09:30" />
              </View>
              <View style={{ flex: 2 }}>
                <Input label="Room" value={room} onChangeText={setRoom} placeholder="Exam hall" />
              </View>
            </Row>
            <Input label="Format" placeholder="e.g. 2 hours · 3 essay questions" value={format} onChangeText={setFormat} />
            <Input label="Topics (one per line)" placeholder={'Topic 1\nTopic 2\nTopic 3'} value={topics} onChangeText={setTopics} multiline />
          </>
        )}

        {kind === 'lecture' && (
          <>
            <ModulePicker value={moduleId} onChange={setModuleId} />
            <Input label="Title" placeholder="e.g. Week 4 — Thermodynamics" value={title} onChangeText={setTitle} />
            <Input
              label="Transcript or notes"
              placeholder="Paste a transcript, your notes or lecture slides text…"
              value={notes}
              onChangeText={setNotes}
              multiline
              style={{ minHeight: 240 }}
            />
          </>
        )}

        {kind === 'calendar' && (
          <>
            <Card tone="blue" style={{ marginBottom: space.xl }}>
              <Text style={type.bodyStrong}>Where to find your link</Text>
              <Text style={[type.caption, { marginTop: 6, lineHeight: 21 }]}>
                Open your university’s online timetable, look for “Subscribe”, “Export” or “iCal”, and copy the link (it usually ends in .ics). Each class is matched to the right module, and your timetable stays in sync with the link by itself.
              </Text>
            </Card>
            <Input label="Calendar link" placeholder="https://timetable.youruni.ac.uk/…/calendar.ics" value={url} onChangeText={setUrl} autoCapitalize="none" keyboardType="url" />
            <Input label="Or paste .ics contents" placeholder="BEGIN:VCALENDAR…" value={icsText} onChangeText={setIcsText} multiline autoCapitalize="none" />
          </>
        )}

        {msg ? <Text style={[type.caption, { color: msg.startsWith('Imported') ? colors.success : colors.danger, marginBottom: space.md, fontWeight: '600' }]}>{msg}</Text> : null}
        <Button
          label={kind === 'calendar' ? 'Sync now' : kind === 'lecture' ? (editing ? 'Save & summarise' : 'Save & make study set') : 'Save'}
          icon={kind === 'lecture' || kind === 'assignment' || kind === 'exam' ? 'sparkles' : 'checkmark'}
          loading={busy}
          onPress={save}
          style={{ marginTop: space.sm }}
        />
        {kind === 'calendar' && s.calendarUrl ? (
          <Button
            label="Stop syncing"
            variant="ghost"
            onPress={() =>
              confirm('Stop syncing your timetable?', 'UniCircle will stop checking your university timetable for changes.', 'Stop syncing', async () => {
                const remove = await ask('Remove its classes too?', Platform.OS === 'web' ? 'Choose OK to remove the classes it added, or Cancel to keep them.' : 'Remove the classes it added, or keep them on your timetable?', 'Remove classes', 'Keep classes');
                stopCalendarSync(remove);
                showToast({ title: 'Stopped syncing', body: remove ? 'Its classes were removed.' : 'Your classes are still on your timetable.' });
                router.canGoBack() ? router.back() : router.replace('/plan');
              })
            }
            style={{ marginTop: space.sm }}
          />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
