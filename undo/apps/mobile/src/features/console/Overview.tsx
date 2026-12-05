import { Pressable, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { ModerationOverviewDto, QueueStat, StaffTwoStepDto } from '@undo/shared';
import { Text } from '../../ui/components';
import { STAFF_TWO_STEP_KEY } from '../StaffGate';
import { get } from '../../lib/api';
import { PRIORITY_LABELS, waitingFor } from '../moderation';
import { radii, spacing, useColors } from '../../ui/theme';

export function Overview({
  data,
  onOpen,
}: {
  data: ModerationOverviewDto;
  onOpen: (section: 'reports' | 'photos' | 'chat') => void;
}) {
  const staff = useQuery({ queryKey: STAFF_TWO_STEP_KEY, queryFn: () => get<StaffTwoStepDto>('/v1/staff/two-step') });
  const priorities = Object.entries(PRIORITY_LABELS)
    .map(([p, label]) => `${label} ${data.reports.byPriority[p] ?? 0}`)
    .join(' · ');

  return (
    <View>
      <Text variant="displayS" style={{ marginBottom: spacing.xs }}>
        Overview
      </Text>
      <Text variant="secondary" muted style={{ marginBottom: spacing.lg }}>
        Signed in as {data.role === 'admin' ? 'an admin' : 'a moderator'}.
        {staff.data?.verifiedUntil
          ? ` Two-step check valid until ${new Date(staff.data.verifiedUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
          : ''}{' '}
        Everything you open and decide is recorded in the audit log.
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
        <Card title="Reports" stat={data.reports} detail={priorities} onPress={() => onOpen('reports')} testID="overview-reports" />
        <Card title="Profile photos" stat={data.profilePhotos} onPress={() => onOpen('photos')} testID="overview-photos" />
        <Card
          title="Chat photos"
          stat={data.chatPhotos}
          detail="Recipients can’t open these until approved."
          onPress={() => onOpen('chat')}
          testID="overview-chat"
        />
      </View>
    </View>
  );
}

function Card({ title, stat, detail, onPress, testID }: { title: string; stat: QueueStat; detail?: string; onPress: () => void; testID: string }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${stat.waiting} waiting${stat.oldestAt ? `, oldest ${waitingFor(stat.oldestAt)}` : ''}`}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => ({
        flexGrow: 1,
        flexBasis: 240,
        padding: spacing.lg,
        borderRadius: radii.card,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.surface,
        opacity: pressed ? 0.8 : 1,
        gap: 4,
      })}
    >
      <Text variant="overline" muted>
        {title}
      </Text>
      <Text variant="displayM">{stat.waiting}</Text>
      <Text variant="secondary" color={stat.oldestAt ? c.text : c.textSecondary}>
        {stat.oldestAt ? `Oldest waiting ${waitingFor(stat.oldestAt)}` : 'Nothing waiting'}
      </Text>
      {detail ? (
        <Text variant="caption" muted>
          {detail}
        </Text>
      ) : null}
    </Pressable>
  );
}
