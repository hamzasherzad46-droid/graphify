import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { SparkDto } from '@undo/shared';
import { get } from '../../lib/api';
import { keys } from '../../lib/cache';
import { Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { spacing, useColors } from '../../ui/theme';
import { ChemistryBar } from './ChemistryBar';

/** Loads Spark for a conversation (shared by the chat bar and the Spark screen). */
export function useSpark(conversationId: string, enabled: boolean) {
  return useQuery({
    queryKey: keys.spark(conversationId),
    queryFn: () => get<SparkDto>(`/v1/conversations/${conversationId}/spark`),
    enabled,
    retry: false,
  });
}

/** One line on where Spark is up to, from this person's side. */
export function sparkStatus(spark: SparkDto, name: string): { line: string; needsYou: boolean } {
  const current = spark.current;
  const full = spark.progress.done >= spark.progress.target;
  if (current && !current.mine) {
    return { line: current.theyAnswered ? `${name} answered. Answer to see theirs` : 'New question for you both', needsYou: true };
  }
  if (current) return { line: `Waiting for ${name} to answer`, needsYou: false };
  if (full && spark.dateIdea) return { line: `Date idea: ${spark.dateIdea.title}`, needsYou: false };
  if (full) return { line: 'Chemistry bar full. See a date idea', needsYou: true };
  if (spark.history.length === 0) return { line: 'Answer the same question, privately', needsYou: false };
  if (spark.canAskNext) return { line: 'Ready for the next question', needsYou: false };
  return { line: 'Every Spark question answered', needsYou: false };
}

/**
 * Spark at the top of a chat: the chemistry bar and what's waiting. Hidden while Voice First
 * applies (Spark starts after the first reply) and when Spark isn't switched on.
 */
export function SparkBar({ conversationId, name }: { conversationId: string; name: string }) {
  const c = useColors();
  const spark = useSpark(conversationId, true);
  const data = spark.data;
  if (!data || data.lock) return null;
  const { line, needsYou } = sparkStatus(data, name);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Spark. ${line}. Chemistry ${Math.min(data.progress.done, data.progress.target)} of ${data.progress.target}`}
      onPress={() => router.push(`/spark/${conversationId}`)}
      testID="spark-bar"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
        backgroundColor: c.surface,
        borderBottomWidth: 1,
        borderBottomColor: c.border,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Icon name="spark" size={20} color={needsYou ? c.accent : c.primaryText} />
      <View style={{ flex: 1, gap: spacing.xxs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
          <Text variant="caption" muted>
            Spark
          </Text>
          {needsYou ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.accent }} /> : null}
        </View>
        <Text variant="secondary" numberOfLines={1} testID="spark-bar-line">
          {line}
        </Text>
        <ChemistryBar done={data.progress.done} target={data.progress.target} compact />
      </View>
      <View style={{ transform: [{ rotate: '180deg' }] }}>
        <Icon name="back" size={16} color={c.textSecondary} />
      </View>
    </Pressable>
  );
}
