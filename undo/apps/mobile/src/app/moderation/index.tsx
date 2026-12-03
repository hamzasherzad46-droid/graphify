import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReportSummaryDto } from '@undo/shared';
import { errorMessage, fieldErrors, get, post } from '../../lib/api';
import { mediaUrl } from '../../lib/config';
import { Button, Field, Header, Loading, Notice, Screen, Segmented, Text } from '../../ui/components';
import { Sheet } from '../../ui/Sheet';
import { goBack } from '../../features/navigation';
import { categoryLabel, formatDateTime, PRIORITY_LABELS } from '../../features/moderation';
import { radii, spacing, useColors } from '../../ui/theme';

type Tab = 'reports' | 'photos';
type Status = 'open' | 'actioned' | 'dismissed';

interface PendingPhoto {
  id: string;
  userId: string;
  displayName: string | null;
  url: string;
  uploadedAt: string;
}

export default function Moderation() {
  const [tab, setTab] = useState<Tab>('reports');
  return (
    <Screen>
      <Header title="Moderation" onBack={() => goBack()} />
      <Text variant="caption" muted style={{ marginBottom: spacing.md }}>
        Every report you open and every decision you make is recorded in the audit log.
      </Text>
      <Segmented
        options={[
          { value: 'reports', label: 'Reports' },
          { value: 'photos', label: 'Photos' },
        ]}
        value={tab}
        onChange={setTab}
      />
      <View style={{ height: spacing.lg }} />
      {tab === 'reports' ? <Reports /> : <Photos />}
    </Screen>
  );
}

function Reports() {
  const c = useColors();
  const [status, setStatus] = useState<Status>('open');
  const reports = useQuery({
    queryKey: ['admin', 'reports', status],
    queryFn: () => get<ReportSummaryDto[]>(`/v1/admin/reports?status=${status}`),
  });

  return (
    <View>
      <Segmented
        options={[
          { value: 'open', label: 'Open' },
          { value: 'actioned', label: 'Actioned' },
          { value: 'dismissed', label: 'Dismissed' },
        ]}
        value={status}
        onChange={setStatus}
      />
      <View style={{ height: spacing.md }} />
      {reports.isLoading ? (
        <Loading />
      ) : reports.error ? (
        <Notice tone="danger">{errorMessage(reports.error)}</Notice>
      ) : !reports.data?.length ? (
        <Text muted>No {status} reports.</Text>
      ) : (
        reports.data.map((r) => (
          <Pressable
            key={r.id}
            accessibilityRole="button"
            accessibilityLabel={`${PRIORITY_LABELS[r.priority]} report: ${categoryLabel(r.category)} about ${r.reportedUser.displayName ?? 'a deleted account'}`}
            onPress={() => router.push(`/moderation/report/${r.id}`)}
            style={({ pressed }) => ({
              padding: spacing.md,
              borderRadius: radii.card,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.surface,
              marginBottom: spacing.sm,
              opacity: pressed ? 0.8 : 1,
              gap: 4,
            })}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
              <Text variant="overline" color={r.priority <= 2 ? c.danger : c.textSecondary}>
                {PRIORITY_LABELS[r.priority]}
              </Text>
              <Text variant="caption" muted>
                {formatDateTime(r.createdAt)}
              </Text>
            </View>
            <Text variant="title">{categoryLabel(r.category)}</Text>
            <Text variant="secondary" muted>
              About {r.reportedUser.displayName ?? 'a deleted account'}
              {r.reportedUser.status && r.reportedUser.status !== 'active' ? ` (${r.reportedUser.status})` : ''} · from{' '}
              {r.context}
            </Text>
          </Pressable>
        ))
      )}
    </View>
  );
}

function Photos() {
  const c = useColors();
  const qc = useQueryClient();
  const photos = useQuery({ queryKey: ['admin', 'photos'], queryFn: () => get<PendingPhoto[]>('/v1/admin/photos') });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<PendingPhoto | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>();

  async function decide(photo: PendingPhoto, decision: 'approve' | 'reject', why?: string) {
    setBusy(photo.id);
    setError(null);
    setReasonError(undefined);
    try {
      await post(`/v1/admin/photos/${photo.id}/decision`, why ? { decision, reason: why } : { decision });
      setRejecting(null);
      setReason('');
      await qc.invalidateQueries({ queryKey: ['admin', 'photos'] });
    } catch (err) {
      const f = fieldErrors(err);
      if (f.reason) setReasonError(f.reason);
      else setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <View>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {photos.isLoading ? (
        <Loading />
      ) : photos.error ? (
        <Notice tone="danger">{errorMessage(photos.error)}</Notice>
      ) : !photos.data?.length ? (
        <Text muted>No photos are waiting for review.</Text>
      ) : (
        photos.data.map((p) => (
          <View key={p.id} style={{ marginBottom: spacing.xl, gap: spacing.sm }}>
            <Image
              source={{ uri: mediaUrl(p.url) }}
              style={{ width: '100%', aspectRatio: 4 / 5, borderRadius: radii.card, backgroundColor: c.surface }}
              contentFit="cover"
              accessibilityLabel={`Photo uploaded by ${p.displayName ?? 'a member'}`}
            />
            <Text variant="secondary" muted>
              {p.displayName ?? 'Member without a profile yet'} · uploaded {formatDateTime(p.uploadedAt)}
            </Text>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Button label="Approve" style={{ flex: 1 }} loading={busy === p.id} onPress={() => decide(p, 'approve')} />
              <Button label="Reject" kind="secondary" style={{ flex: 1 }} onPress={() => setRejecting(p)} />
            </View>
          </View>
        ))
      )}
      <Sheet visible={rejecting !== null} onClose={() => setRejecting(null)} title="Reject photo">
        <Text muted style={{ marginBottom: spacing.md }}>
          The member sees this reason, so write it for them: for example “Your face needs to be clearly visible” or “Photos
          can’t include nudity”.
        </Text>
        <Field label="Reason" value={reason} onChangeText={setReason} error={reasonError} maxLength={500} />
        <Button
          label="Reject photo"
          kind="destructive"
          loading={busy === rejecting?.id}
          onPress={() => rejecting && decide(rejecting, 'reject', reason.trim())}
        />
      </Sheet>
    </View>
  );
}
