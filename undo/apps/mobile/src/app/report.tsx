import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { REPORT_CATEGORIES, type ReportCategory } from '@undo/shared';
import { errorMessage, fieldErrors, post } from '../lib/api';
import { keys } from '../lib/cache';
import { hidePerson } from '../lib/hidden-people';
import { Button, Field, Header, Notice, Screen, Section, Text, ToggleRow } from '../ui/components';
import { Icon } from '../ui/icons';
import { goBack } from '../features/navigation';
import { radii, spacing, useColors } from '../ui/theme';

type Context = 'profile' | 'conversation' | 'other';

export default function Report() {
  const params = useLocalSearchParams<{ userId: string; name?: string; context?: string }>();
  const context: Context = params.context === 'conversation' || params.context === 'profile' ? params.context : 'other';
  const name = params.name || 'this person';
  const c = useColors();
  const qc = useQueryClient();
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [details, setDetails] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [done, setDone] = useState<{ blocked: boolean } | null>(null);

  async function submit() {
    if (!category || !params.userId) return;
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const res = await post<{ reportId: string; blocked: boolean }>('/v1/reports', {
        userId: params.userId,
        category,
        context,
        details,
        alsoBlock,
      });
      hidePerson(params.userId);
      if (res.blocked) {
        void qc.invalidateQueries({ queryKey: keys.conversations });
        void qc.invalidateQueries({ queryKey: keys.blocks });
      }
      setDone({ blocked: res.blocked });
    } catch (err) {
      setError(errorMessage(err));
      setFields(fieldErrors(err));
    } finally {
      setBusy(false);
    }
  }

  function finish() {
    // A blocked conversation no longer exists, so return to the list rather than to it.
    if (done?.blocked && context === 'conversation') router.dismissTo('/chats');
    else goBack('/discover');
  }

  if (done) {
    return (
      <Screen footer={<Button label="Done" onPress={finish} testID="report-done" />}>
        <View style={{ flex: 1, justifyContent: 'center', gap: spacing.md }}>
          <Icon name="shield" size={40} color={c.success} />
          <Text variant="displayM" accessibilityRole="header">
            Thanks for telling us
          </Text>
          <Text muted>
            Our safety team will review your report. {name} won’t be told who reported them.
            {done.blocked ? ` You’ve also blocked ${name}, so you won’t see each other again.` : ''}
          </Text>
          <Text muted>If you’re in danger right now, call 999.</Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <Button label="Send report" onPress={submit} loading={busy} disabled={!category || !params.userId} testID="submit-report" />
      }
    >
      <Header title={`Report ${name}`} onBack={() => goBack('/discover')} />
      {!params.userId ? <Notice tone="danger">We couldn’t tell who this report is about. Go back and try again.</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Section title="What happened?">
        <View accessibilityRole="radiogroup" style={{ gap: spacing.xs }}>
          {REPORT_CATEGORIES.map((cat) => {
            const selected = category === cat.id;
            return (
              <Pressable
                key={cat.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={cat.label}
                onPress={() => setCategory(cat.id)}
                testID={`report-${cat.id}`}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.sm,
                  padding: spacing.md,
                  borderRadius: radii.card,
                  borderWidth: selected ? 2 : 1,
                  borderColor: selected ? c.primaryText : c.border,
                  backgroundColor: c.surface,
                }}
              >
                <View
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 10,
                    borderWidth: 2,
                    borderColor: selected ? c.primaryText : c.textSecondary,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {selected ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.primaryText }} /> : null}
                </View>
                <Text style={{ flex: 1 }}>{cat.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </Section>
      <Field
        label="Anything else we should know? (optional)"
        value={details}
        onChangeText={setDetails}
        multiline
        maxLength={2000}
        style={{ minHeight: 110, textAlignVertical: 'top' }}
        error={fields.details}
        testID="report-details"
      />
      <ToggleRow
        label={`Also block ${name}`}
        description="Recommended. They won’t be told, and the match and conversation end for both of you."
        value={alsoBlock}
        onChange={setAlsoBlock}
      />
      <Text variant="caption" muted style={{ marginTop: spacing.sm }}>
        Their profile, and your recent messages with them if you have matched, will be copied into the report as evidence.
      </Text>
    </Screen>
  );
}
