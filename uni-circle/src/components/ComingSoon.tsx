import { AppText, Screen } from '@/components/ui';

/** Temporary content for tabs that later stages fill in. */
export function ComingSoon({ title, stage }: { title: string; stage: number }) {
  return (
    <Screen>
      <AppText variant="title">{title}</AppText>
      <AppText muted>Coming in stage {stage}.</AppText>
    </Screen>
  );
}
