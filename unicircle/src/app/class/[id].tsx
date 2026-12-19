import { ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Empty, FadeIn, PressableScale, Row, SheetHeader } from '@/components/ui';
import { actions, moduleById, useApp } from '@/store';
import { confirm } from '@/lib/confirm';
import { isLink } from '@/lib/calendar-sync';
import { showToast } from '@/lib/toast';
import { colors, radius, space, type } from '@/lib/theme';
import { DAY_NAMES, fmtDate, minutesOf } from '@/lib/date';

/** "1 hr 30 min", "45 min", "3 hrs". */
function length(start: string, end: string) {
  const m = Math.max(0, minutesOf(end) - minutesOf(start));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} min`;
  return `${h} ${h === 1 ? 'hr' : 'hrs'}${r ? ` ${r} min` : ''}`;
}

/** One class, in full: what, when, where. Tapped from the timetable. */
export default function ClassDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useApp();
  const insets = useSafeAreaInsets();
  const c = s.sessions.find((x) => x.id === id);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/plan'));

  if (!c) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <SheetHeader title="Class" onClose={close} />
        <Empty icon="calendar-outline" title="Class not found" body="It may have been deleted." />
      </View>
    );
  }
  const m = moduleById(s, c.moduleId);
  const when = c.day !== undefined ? `Every ${DAY_NAMES[c.day]}` : c.date ? fmtDate(c.date) : '';

  const remove = () =>
    confirm('Delete this class?', `${c.day !== undefined ? `It will be removed from every ${DAY_NAMES[c.day]} on your timetable.` : 'It will be removed from your timetable.'}${c.source === 'calendar' ? ' It won’t come back when your timetable syncs.' : ''}`, 'Delete', () => {
      const copy = { ...c };
      actions.removeSession(c.id);
      close();
      showToast({ title: 'Class deleted', body: copy.title, icon: 'trash-outline', quiet: true, action: { label: 'Undo', onPress: () => actions.restoreSession(copy) } });
    });

  const facts = [
    { icon: 'time-outline' as const, title: `${c.start} – ${c.end}`, sub: `${when} · ${length(c.start, c.end)}` },
    { icon: 'location-outline' as const, title: c.room || 'Room to be confirmed' },
    ...(c.source === 'calendar' ? [{ icon: 'sync-outline' as const, title: 'From your university timetable', sub: isLink(s.calendarUrl) ? 'Changes your university makes appear here by themselves' : 'Changes there appear here when you sync again' }] : []),
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title="Class" onClose={close} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: insets.bottom + 48 }}>
        <FadeIn>
          <Row gap={10} style={{ alignItems: 'flex-start' }}>
            <View style={{ width: 4, height: 18, marginTop: 1, borderRadius: 2, backgroundColor: m.color }} />
            <Text style={[type.caption, { fontWeight: '600', flexShrink: 1 }]} numberOfLines={2}>
              {m.name} · {c.kind}
            </Text>
          </Row>
          <Text style={[type.title, { marginTop: space.sm }]}>{c.title}</Text>

          <View style={{ marginTop: space.xl, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
            {facts.map((f, i) => (
              <Row key={f.icon} gap={space.md} style={{ alignItems: 'flex-start', paddingHorizontal: space.lg, paddingVertical: 16, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                <Ionicons name={f.icon} size={20} color={colors.textMuted} style={{ marginTop: 1 }} />
                <View style={{ flex: 1 }}>
                  <Text style={type.bodyStrong}>{f.title}</Text>
                  {f.sub ? <Text style={[type.caption, { marginTop: 2 }]}>{f.sub}</Text> : null}
                </View>
              </Row>
            ))}
          </View>

          <Button
            label="Record this class"
            icon="mic"
            style={{ marginTop: space.xl }}
            onPress={() => router.replace({ pathname: '/record', params: { moduleId: c.moduleId, title: c.title } })}
          />
          <PressableScale onPress={remove} accessibilityRole="button" style={{ alignSelf: 'center', marginTop: space.lg, paddingVertical: 12, paddingHorizontal: space.lg }}>
            <Row gap={8}>
              <Ionicons name="trash-outline" size={17} color={colors.danger} />
              <Text style={{ color: colors.danger, fontSize: 16, fontWeight: '600' }}>Delete class</Text>
            </Row>
          </PressableScale>
        </FadeIn>
      </ScrollView>
    </View>
  );
}
