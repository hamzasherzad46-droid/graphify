import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, ModuleDot, ProgressBar, Row, Tag } from './ui';
import { assignmentProgress, moduleById, useApp } from '@/store';
import { colors, radius, space, type } from '@/lib/theme';
import { daysUntil, fmtDate, relativeDay } from '@/lib/date';
import type { Assignment } from '@/data/types';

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
      <Row gap={8}>
        <ModuleDot color={m.color} size={9} />
        <Text style={[type.caption, { fontWeight: '700', flexShrink: 1 }]} numberOfLines={1}>
          {m.name}
        </Text>
      </Row>
      <Text style={[type.subheading, { marginTop: space.sm, lineHeight: 23, minHeight: compact ? 46 : undefined }]} numberOfLines={compact ? 2 : 3}>
        {a.title}
      </Text>
      <Text style={[type.caption, { marginTop: 4 }]}>
        {a.kind} · {a.weight}% · due {fmtDate(a.due)}
      </Text>
      <View style={{ marginTop: space.lg }}>
        <ProgressBar value={p} color={m.color} />
        <Row style={{ justifyContent: 'space-between', marginTop: space.sm }}>
          <Text style={type.caption}>
            {a.milestones.filter((x) => x.done).length} of {a.milestones.length} steps done
          </Text>
          <Tag label={a.submitted ? 'Submitted' : relativeDay(a.due)} color={a.submitted ? colors.success : tone.color} bg={a.submitted ? colors.successSoft : tone.bg} />
        </Row>
      </View>
    </Card>
  );
}
