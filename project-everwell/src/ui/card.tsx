import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { colour, RADIUS } from './theme';

const PAPER = { white: colour.card, accent: colour.accent, dark: colour.main } as const;

/** A rounded block that holds one idea. A photo goes edge to edge at the top. */
export const Card = ({
  children,
  photo,
  paper = 'white',
  style,
}: {
  children: ReactNode;
  photo?: ReactNode;
  paper?: keyof typeof PAPER;
  style?: ViewStyle;
}) => (
  <View style={[styles.card, { backgroundColor: PAPER[paper] }]}>
    {photo}
    <View style={[styles.inside, style]}>{children}</View>
  </View>
);

const styles = StyleSheet.create({
  card: { borderRadius: RADIUS, overflow: 'hidden' },
  inside: { padding: 22, gap: 12 },
});
