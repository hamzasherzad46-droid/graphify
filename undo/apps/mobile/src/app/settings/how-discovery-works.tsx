import type { ReactNode } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useSession } from '../../lib/session';
import { Button, Header, Screen, Text } from '../../ui/components';
import { goBack } from '../../features/navigation';
import { radii, spacing, useColors } from '../../ui/theme';

function Part({ title, children, testID }: { title: string; children: ReactNode; testID?: string }) {
  return (
    <View style={{ marginBottom: spacing.xl, gap: spacing.sm }} testID={testID}>
      <Text variant="displayS" accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

function Para({ children }: { children: ReactNode }) {
  return <Text muted>{children}</Text>;
}

/**
 * The plain-English page docs/10-roadmap.md §10.5 requires before discovery bands can be used.
 * Sections follow what this deployment actually does (from capabilities).
 */
export default function HowDiscoveryWorks() {
  const c = useColors();
  const { capabilities } = useSession();
  const range = capabilities?.features.discoveryRange ?? false;
  const sensitive = capabilities?.features.sensitiveFilters ?? false;

  return (
    <Screen>
      <Header title="How discovery works" onBack={() => goBack()} />

      <Part title="Who you can see">
        <Para>
          Everyone you see has passed an age check and has a photo approved by our team. You see people who fit your preferences
          (who you want to see, age, distance, and any extra filters you set) and whose preferences you fit, and who share at least
          one of your tags: Relationship, Casual or Friends. It works both ways, so nobody is shown to people they’ve ruled out.
        </Para>
        <Para>
          Passing on someone hides them for 30 days. Blocking hides you from each other for good. If someone passes on you, you
          won’t see them for 30 days either. Members with UNDUX can undo their own passes from the last 24 hours. Nobody is ever
          told that you passed on them.
        </Para>
      </Part>

      <Part title="Likes" testID="likes-part">
        <Para>
          When two people like each other, it’s a match. Everyone can see how many people have liked them. Members with UNDUX can
          also see who: everyone who liked them and who they haven’t decided on yet, so they can like back or pass. So if you like
          someone with UNDUX, they may see that you did before deciding.
        </Para>
      </Part>

      <Part title="The order">
        <Para>
          Compatibility puts people first who share your interests, languages and tags, are nearer,
          and have been active recently. Random shows the same people in a genuinely random order.
        </Para>
        <Para>We never rate looks, and nobody can pay to be shown higher.</Para>
      </Part>

      <Part title="Your private discovery range" testID="range-part">
        {range ? (
          <>
            <Para>
              Everyone has a private band from 1 to 10. It comes from the last 90 days of likes and passes on your profile, compared
              with how the same people choose in general: a like from someone who likes almost everyone counts for less than a like
              from someone choosy.
            </Para>
            <Para>
              You see people in your band and below, plus a small share of the band just above. Everyone new starts in the middle
              band and is shown to every band for their first two weeks. Until enough people have history, everyone stays in the
              middle.
            </Para>
            <Para>
              With UNDO+, you see everyone up to two bands above yours instead of a small share of the band just above. With
              UNDUX, you see every band. Neither changes your own band or who sees you, and neither can make anyone like you back.
            </Para>
            <Para>
              It never uses your photos, looks, ethnicity, skin tone, messages or payments. Your band is never shown to anyone, and
              not as a number in the app; your data export includes it. We check regularly that bands don’t treat any group unfairly.
            </Para>
            <Para>The Wheel uses your range too. Mutuals doesn’t: people your connections know are shown whatever their band.</Para>
          </>
        ) : (
          <Para>
            Not switched on in this version. Nobody is grouped by how often they’re liked: everyone who fits your preferences can be
            shown to you.
          </Para>
        )}
      </Part>

      <Part title="Ethnicity and skin tone filters" testID="sensitive-part">
        {sensitive ? (
          <>
            <Para>
              Optional, and only with your explicit consent. They hide only people who chose to share a value outside your
              preference; people who haven’t shared are always shown. They work both ways.
            </Para>
            <Para>
              They’re never used to rank anyone or to set anyone’s range, never guessed from photos, and nobody sees what you shared.
              You can withdraw at any time, which deletes it.
            </Para>
            <Button
              label="Ethnicity and skin tone settings"
              kind="secondary"
              onPress={() => router.push('/settings/sensitive')}
              style={{ alignSelf: 'flex-start' }}
            />
          </>
        ) : (
          <Para>Not available in this version.</Para>
        )}
      </Part>

      <Part title="The Wheel and Mutuals">
        <Para>
          The Wheel picks from the same people Discover would show you, and our server decides where it stops before it turns.
          Mutuals shows people your connections know, if you fit each other’s preferences.
        </Para>
      </Part>

      <View style={{ backgroundColor: c.surface, borderRadius: radii.card, padding: spacing.md, gap: spacing.sm, marginBottom: spacing.xl }}>
        <Text variant="title">Your data</Text>
        <Para>Download everything we hold about you, including your discovery range, from Account and data.</Para>
        <Button label="Account and data" kind="secondary" onPress={() => router.push('/settings/account')} style={{ alignSelf: 'flex-start' }} />
      </View>
    </Screen>
  );
}
