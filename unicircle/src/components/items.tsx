import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, ModuleDot, ProgressBar, Row, Tag } from './ui';
import { assignmentProgress, moduleById, useApp } from '@/store';
import { colors, radius, space, type } from '@/lib/theme';
import { daysUntil, fmtDate, minutesOf, relativeDay } from '@/lib/date';
import type { Assignment, ClassSession } from '@/data/types';

/** One class: the time, what it is, and where. Nothing else. */
export function ClassRow({ s, now, added }: { s: ClassSession; now?: Date; added?: boolean }) {
  const state = useApp();
  const m = moduleById(state, s.moduleId);
  const mins = now ? now.getHours() * 60 + now.getMinutes() : -1;
  const live = mins >= minutesOf(s.start) && mins < minutesOf(s.end);
  const past = mins >= minutesOf(s.end);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.lg,
        paddingVertical: space.lg,
        paddingHorizontal: space.lg,
        borderRadius: radius.lg,
        borderWidth: live || added ? 1.5 : 1,
        borderColor: added ? colors.success : live ? colors.blue : colors.border,
        backgroundColor: added ? colors.successSoft : colors.surface,
        opacity: past && !added ? 0.45 : 1,
      }}
    >
      <View style={{ width: 50 }}>
        <Text style={[type.bodyStrong, { fontSize: 15 }]}>{s.start}</Text>
        <Text style={[type.caption, { fontSize: 12 }]}>{s.end}</Text>
      </View>
      <View style={{ width: 3, alignSelf: 'stretch', borderRadius: 2, backgroundColor: m.color }} />
      <View style={{ flex: 1 }}>
        <Text style={type.bodyStrong} numberOfLines={1}>
          {s.title}
        </Text>
        <Text style={[type.caption, { marginTop: 2 }]} numberOfLines={1}>
          {s.room}
        </Text>
      </View>
      {added ? (
        <Text style={[type.caption, { color: colors.success, fontWeight: '700' }]}>Added</Text>
      ) : live ? (
        <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>Now</Text>
      ) : null}
    </View>
  );
}

export function dueTone(iso: string) {
  const d = daysUntil(iso);
  if (d <= 2) return { color: colors.danger, bg: colors.dangerSoft };
  if (d <= 7) return { color: colors.warning, bg: colors.warningSoft };
  return { color: colors.success, bg: colors.successSoft };
}

export function AssignmentCard({ a, compact }: { a: Assignment; compact?: boolean }) {
  const state = useApp();
  const m = moduleById(state, a.moduleId);
  const p = assignmentProgress(a);
  const tone = dueTone(a.due);
  return (
    <Card onPress={() => router.push(`/assignment/${a.id}`)} style={compact ? { width: 250 } : undefined}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={6}>
          <ModuleDot color={m.color} size={8} />
          <Text style={[type.caption, { fontWeight: '700' }]}>{m.code}</Text>
        </Row>
        <Tag label={a.submitted ? 'Submitted' : relativeDay(a.due)} color={a.submitted ? colors.success : tone.color} bg={a.submitted ? colors.successSoft : tone.bg} />
      </Row>
      <Text style={[type.subheading, { marginTop: space.sm, minHeight: compact ? 42 : undefined }]} numberOfLines={2}>
        {a.title}
      </Text>
      <Text style={[type.caption, { marginTop: 4 }]}>
        {a.kind} · {a.weight}% · due {fmtDate(a.due)}
      </Text>
      <View style={{ marginTop: space.md }}>
        <ProgressBar value={p} color={m.color} />
        <Text style={[type.caption, { marginTop: 6, fontSize: 12 }]}>
          {a.milestones.filter((x) => x.done).length}/{a.milestones.length} steps done
        </Text>
      </View>
    </Card>
  );
}
