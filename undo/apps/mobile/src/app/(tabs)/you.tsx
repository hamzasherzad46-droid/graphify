import { View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { useQuery } from '@tanstack/react-query';
import { GENDER_LABELS, INTENT_TAG_LABELS, MAX_SOUNDTRACK_SONGS, type PremiumStateDto } from '@undo/shared';
import { get } from '../../lib/api';
import { keys } from '../../lib/cache';
import { mediaUrl } from '../../lib/config';
import { statusLine } from '../../features/premium';
import { useMe, useSession } from '../../lib/session';
import { Button, ListRow, Notice, Screen, Section, Segmented, Text } from '../../ui/components';
import { APPEARANCE_OPTIONS, useAppearance } from '../../ui/appearance';
import { radii, spacing, useColors } from '../../ui/theme';

export default function You() {
  const me = useMe();
  const { capabilities, signOut } = useSession();
  const c = useColors();
  const appearance = useAppearance();
  const main = me.photos[0];
  const pendingPhotos = me.photos.filter((p) => p.status === 'pending').length;
  const rejectedPhotos = me.photos.filter((p) => p.status === 'rejected').length;
  const premium = useQuery({ queryKey: keys.premium, queryFn: () => get<PremiumStateDto>('/v1/premium') });
  const premiumStatus = premium.data?.status;
  // Shown when Premium can be bought, or when this person has it (for example given by the team).
  const showPremium = !!capabilities?.features.premium || !!premiumStatus?.active;

  return (
    <Screen edges={['top']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.xl }}>
        <Image
          source={main ? { uri: mediaUrl(main.thumbUrl) } : undefined}
          style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: c.surface }}
          accessibilityLabel="Your main photo"
        />
        <View style={{ flex: 1 }}>
          <Text variant="displayS" accessibilityRole="header">
            {me.profile?.displayName}, {me.user.age}
          </Text>
          <Text muted>
            {me.profile
              ? [GENDER_LABELS[me.profile.gender], ...me.profile.intents.map((tag) => INTENT_TAG_LABELS[tag])].join(' · ')
              : ''}
          </Text>
        </View>
      </View>

      {me.user.status === 'suspended' ? (
        <Notice tone="danger">
          Your account is suspended, so discovery and messaging are paused. You can still change your settings, download
          your data or delete your account.
        </Notice>
      ) : null}
      {me.profile && !me.profile.visible ? (
        <Notice tone="warning">You’re hidden from discovery. People you’ve matched with can still message you.</Notice>
      ) : null}
      {pendingPhotos ? (
        <Notice>
          {pendingPhotos === 1 ? 'One photo is' : `${pendingPhotos} photos are`} waiting for review. Only approved photos are shown to
          other people.
        </Notice>
      ) : null}
      {rejectedPhotos ? (
        <Notice tone="warning">
          {rejectedPhotos === 1 ? 'One photo was' : `${rejectedPhotos} photos were`} not approved. Open Photos to see why.
        </Notice>
      ) : null}

      <Section title="Profile">
        <ListRow icon="user" label="Edit profile" detail="Name, bio, tags, prompts, interests, place" onPress={() => router.push('/settings/profile')} />
        <ListRow icon="plus" label="Photos" detail={`${me.photos.length} of 6`} onPress={() => router.push('/settings/photos')} />
        <ListRow
          icon="music"
          label="Soundtrack"
          detail={`${me.profile?.soundtrack.length ?? 0} of ${MAX_SOUNDTRACK_SONGS} songs`}
          onPress={() => router.push('/settings/soundtrack')}
        />
        {capabilities?.features.profileCoach ? (
          <ListRow
            icon="spark"
            label="Profile Coach"
            detail="Honest photo feedback, the best order, bio and prompt ideas"
            onPress={() => router.push('/settings/coach')}
          />
        ) : null}
        <ListRow icon="compass" label="Discovery preferences" detail="Who you see and how far" onPress={() => router.push('/settings/preferences')} />
        <ListRow
          icon="info"
          label="How discovery works"
          detail="Who you see, in what order, and why"
          onPress={() => router.push('/settings/how-discovery-works')}
        />
      </Section>

      {showPremium ? (
        <Section title="Membership">
          <ListRow
            icon="spark"
            label="UNDO+ and UNDUX"
            detail={premiumStatus?.active ? statusLine(premiumStatus) : 'What they add, plans and prices'}
            onPress={() => router.push('/premium')}
          />
        </Section>
      ) : null}

      <Section title="Plans">
        <ListRow icon="calendar" label="Your plans" detail="Things you’re planning with your matches" onPress={() => router.push('/plans')} />
      </Section>

      <Section title="Appearance">
        <Segmented options={APPEARANCE_OPTIONS} value={appearance.pref} onChange={appearance.setPref} />
      </Section>

      <Section title="Privacy and safety">
        <ListRow icon="bell" label="Notifications" detail="Messages, matches, plans and reminders" onPress={() => router.push('/settings/notifications')} />
        <ListRow icon="shield" label="Privacy" detail="Visibility, distance, read receipts, typing, activity" onPress={() => router.push('/settings/privacy')} />
        <ListRow icon="close" label="Blocked people" onPress={() => router.push('/settings/blocked')} />
        <ListRow icon="info" label="Safety and help" detail="Reporting, meeting safely, urgent help" onPress={() => router.push('/settings/safety')} />
        <ListRow icon="shield" label="Trusted contact" detail="Who gets your date details and check-in alerts" onPress={() => router.push('/settings/safety-contact')} />
      </Section>

      <Section title="Account">
        <ListRow icon="user" label="Account and data" detail={me.user.email} onPress={() => router.push('/settings/account')} />
        {me.user.isStaff ? (
          <ListRow icon="flag" label="Moderation" detail="Staff console: reports, photo queues, members" onPress={() => router.push('/moderation')} />
        ) : null}
      </Section>

      {capabilities && capabilities.environment !== 'production' ? (
        <View style={{ backgroundColor: c.surface, borderRadius: radii.card, padding: spacing.md, marginBottom: spacing.xl, gap: 4 }}>
          <Text variant="overline" muted>
            This build
          </Text>
          <Text variant="secondary">
            Development environment. Age check:{' '}
            {capabilities.ageAssurance.provider === 'stripe_identity'
              ? capabilities.ageAssurance.testMode
                ? 'Stripe Identity in test mode (no real ID is checked)'
                : 'Stripe Identity'
              : 'development stand-in, not a real verification'}
            .
            Email:{' '}
            {capabilities.email.deliversRealEmail
              ? 'real delivery'
              : capabilities.email.testInbox
                ? 'not connected; emails to you appear in the test inbox'
                : 'printed in the server log'}
            . Photos: {capabilities.media.moderation === 'manual' ? 'reviewed by a moderator' : 'auto-approved for development'}.
            {capabilities.demoAccountsLikeBack ? ' Demo accounts like you back, say hello and accept connection requests, so you can try matching, chat, photos and Mutuals on your own.' : ''}
            {capabilities.features.discoveryRange ? ' Discovery range: on for testing (it waits for a fairness review before launch).' : ''}
            {capabilities.features.sensitiveFilters
              ? ' Ethnicity and skin-tone filters: on for testing (they wait for a legal review before launch). Demo accounts haven’t shared either, so these filters never hide them.'
              : ''}
          </Text>
          {capabilities.email.testInbox ? (
            <Button
              label="Open test inbox"
              kind="secondary"
              onPress={() => router.push('/settings/test-inbox')}
              style={{ marginTop: spacing.sm }}
              testID="test-inbox"
            />
          ) : null}
        </View>
      ) : null}

      <Button label="Sign out" kind="secondary" onPress={() => void signOut()} testID="sign-out" />
    </Screen>
  );
}
