import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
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
  // The green "Added" glow fades in and out rather than snapping.
  const glow = useRef(new Animated.Value(added ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(glow, { toValue: added ? 1 : 0, duration: added ? 320 : 700, easing: Easing.inOut(Easing.quad), useNativeDriver: false }).start();
  }, [added, glow]);
  return (
    <Animated.View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.lg,
        paddingVertical: space.lg,
        paddingHorizontal: space.lg,
        borderRadius: radius.lg,
        borderWidth: 1.5,
        borderColor: glow.interpolate({ inputRange: [0, 1], outputRange: [live ? colors.blue : colors.border, colors.success] }),
        backgroundColor: colors.surface,
        overflow: 'hidden',
        opacity: past ? glow.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) : 1,
      }}
    >
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.successSoft, opacity: glow }]} />
      <View style={{ width: 50 }}>
        <Text style={[type.bodyStrong, { fontSize: 15 }]}>{s.start}</Text>
        <Text style={type.caption}>{s.end}</Text>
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
        <Animated.Text style={[type.caption, { color: colors.success, fontWeight: '700', opacity: glow }]}>Added</Animated.Text>
      ) : live ? (
        <Text style={[type.caption, { color: colors.blue, fontWeight: '700' }]}>Now</Text>
      ) : null}
    </Animated.View>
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
