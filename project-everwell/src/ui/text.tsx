import { StyleSheet, Text, type TextProps } from 'react-native';
import { useApp } from '../state/store';
import { font, SCALE, type, type TypeKind } from './theme';

interface Props extends TextProps {
  kind?: TypeKind;
  colour?: string;
  centre?: boolean;
  /** Bars at the edge of the screen grow less, so they never cover what's being read. */
  capped?: boolean;
}

/** Every word in the app goes through here, so text size works everywhere. */
export const Txt = ({ kind = 'body', colour, centre, capped, style, ...rest }: Props) => {
  const chosen = SCALE[useApp((state) => state.textSize)];
  const spec = type[kind];
  const size = Math.round(spec.size * (capped ? Math.min(chosen, 1.1) : chosen));
  const level = kind === 'title' || kind === 'h1' ? 1 : kind === 'h2' ? 2 : undefined;
  const large = spec.size >= 22 && spec.fontFamily === font.heading;
  return (
    <Text
      accessibilityRole={level ? 'header' : undefined}
      aria-level={level}
      maxFontSizeMultiplier={capped ? 1.25 : undefined}
      {...rest}
      style={[
        {
          fontFamily: spec.fontFamily,
          fontSize: size,
          lineHeight: Math.round(size * spec.line),
          color: colour ?? spec.colour,
          // Large bold letters look loose without this.
          letterSpacing: large ? (spec.size >= 34 ? -0.028 : -0.018) * size : 0,
        },
        centre && styles.centre,
        style,
      ]}
    />
  );
};

const styles = StyleSheet.create({ centre: { textAlign: 'center' } });
