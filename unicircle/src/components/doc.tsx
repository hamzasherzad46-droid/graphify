/**
 * A plain reading page (privacy policy, community rules): a back button, a title and sections. These
 * pages also open on their own on the web, for the App Store listing, so "back" goes home when
 * there's nothing to go back to.
 */
import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SheetHeader } from './ui';
import { colors, space, type } from '@/lib/theme';

/** When the privacy policy and community rules last changed. */
export const UPDATED = '24 December 2026';

export const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

export function DocPage({ title, updated, intro, children }: { title: string; updated?: string; intro?: string; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SheetHeader title={title} onClose={goBack} closeIcon="chevron-back" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + 48, maxWidth: 680, width: '100%', alignSelf: 'center' }}>
        {updated ? <Text style={[type.caption, { marginTop: space.md }]}>Last updated {updated}</Text> : null}
        {intro ? <Text style={[type.body, { marginTop: space.md, lineHeight: 24 }]}>{intro}</Text> : null}
        {children}
      </ScrollView>
    </View>
  );
}

export function H({ children }: { children: string }) {
  return (
    <Text style={[type.subheading, { marginTop: space.xxl, marginBottom: space.sm }]} accessibilityRole="header">
      {children}
    </Text>
  );
}

export function P({ children }: { children: React.ReactNode }) {
  return <Text style={[type.body, { color: colors.textMuted, lineHeight: 24, marginBottom: space.sm }]}>{children}</Text>;
}

export function Bullets({ items }: { items: React.ReactNode[] }) {
  return (
    <View style={{ gap: 6, marginBottom: space.sm }}>
      {items.map((t, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: space.sm }}>
          <Text style={[type.body, { color: colors.textMuted, lineHeight: 24 }]}>•</Text>
          <Text style={[type.body, { flex: 1, color: colors.textMuted, lineHeight: 24 }]}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

/** Bold lead-in inside a paragraph or bullet. */
export function B({ children }: { children: React.ReactNode }) {
  return <Text style={{ color: colors.text, fontWeight: '600' }}>{children}</Text>;
}

/** A link to another page of the app. */
export function L({ to, children }: { to: '/privacy' | '/terms' | '/support' | '/profile'; children: React.ReactNode }) {
  return (
    <Text style={{ color: colors.blue, fontWeight: '600' }} onPress={() => router.push(to)} accessibilityRole="link">
      {children}
    </Text>
  );
}
