import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, ModuleDot, ProgressBar, Row, Tag } from './ui';
import { assignmentProgress, moduleById, useApp } from '@/store';
import { colors, radius, space, type } from '@/lib/theme';
import { daysUntil, fmtDate, minutesOf, relativeDay } from '@/lib/date';
import type { Assignment, ClassSession } from '@/data/types';

export function ClassRow({ s, now }: { s: ClassSession; now?: Date }) {
  const state = useApp();
  const m = moduleById(state, s.moduleId);
  const mins = now ? now.getHours() * 60 + now.getMinutes() : -1;
  const live = mins >= minutesOf(s.start) && mins < minutesOf(s.end);
  const past = mins >= minutesOf(s.end);
  return (
    <View style={{ flexDirection: 'row', gap: space.md, opacity: past ? 0.45 : 1 }}>
      <View style={{ width: 48, alignItems: 'flex-end', paddingTop: 2 }}>
        <Text style={[type.bodyStrong, { fontSize: 14 }]}>{s.start}</Text>
        <Text style={[type.caption, { fontSize: 12 }]}>{s.end}</Text>
      </View>
      <View
        style={{
          flex: 1,
          flexDirection: 'row',
          backgroundColor: colors.surface,
          borderRadius: radius.md,
          overflow: 'hidden',
          borderWidth: live ? 1.5 : 1,
          borderColor: live ? colors.blue : colors.border,
        }}
      >
        <View style={{ width: 4, backgroundColor: m.color }} />
        <View style={{ flex: 1, padding: space.md }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={[type.caption, { color: m.color, fontWeight: '700' }]}>
              {m.code} · {s.kind}
            </Text>
            {live ? <Tag label="NOW" color={colors.white} bg={colors.blue} /> : null}
          </Row>
          <Text style={[type.bodyStrong, { marginTop: 2 }]} numberOfLines={1}>
            {s.title}
          </Text>
          <Row gap={4} style={{ marginTop: 4 }}>
            <Ionicons name="location-outline" size={13} color={colors.textMuted} />
            <Text style={type.caption} numberOfLines={1}>
              {s.room}
            </Text>
          </Row>
        </View>
      </View>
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
