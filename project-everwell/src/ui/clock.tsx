import { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Text as SvgText } from 'react-native-svg';
import { clockTime, dayAndPart, shortDate } from '../lib/dates';
import { useNow } from '../lib/useNow';
import { Txt } from './text';
import { colour, FIELD, font } from './theme';

const MARKS = Array.from({ length: 12 }, (_, i) => i * 30);
const NUMBERS = [
  { text: '12', x: 100, y: 48 },
  { text: '3', x: 163, y: 110 },
  { text: '6', x: 100, y: 173 },
  { text: '9', x: 37, y: 110 },
];

const Hand = ({ turn, length, width, ink }: { turn: number; length: number; width: number; ink: string }) => (
  <Line
    x1={100}
    y1={100}
    x2={100}
    y2={100 - length}
    stroke={ink}
    strokeWidth={width}
    strokeLinecap="round"
    transform={`rotate(${turn} 100 100)`}
  />
);

/** Kept on its own, so only the clock face redraws every second. */
const Face = ({ size }: { size: number }) => {
  const now = useNow('second');
  const [still, setStill] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setStill);
  }, []);
  const minutes = now.getMinutes() + now.getSeconds() / 60;
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 200 200">
        <Circle cx={100} cy={100} r={97} fill={colour.page} stroke={colour.text} strokeWidth={6} />
        <G stroke={colour.text} strokeLinecap="round">
          {MARKS.filter((turn) => turn % 90 !== 0).map((turn) => (
            <Line key={turn} x1={100} y1={15} x2={100} y2={27} strokeWidth={5} transform={`rotate(${turn} 100 100)`} />
          ))}
        </G>
        {NUMBERS.map(({ text, x, y }) => (
          <SvgText key={text} x={x} y={y} fontSize={30} fontFamily={font.heading} fill={colour.text} textAnchor="middle">
            {text}
          </SvgText>
        ))}
        <Hand turn={(now.getHours() % 12) * 30 + minutes / 2} length={42} width={11} ink={colour.text} />
        <Hand turn={minutes * 6} length={64} width={8} ink={colour.text} />
        {still ? null : <Hand turn={now.getSeconds() * 6} length={72} width={3} ink={colour.main} />}
        <Circle cx={100} cy={100} r={8} fill={still ? colour.text : colour.main} />
      </Svg>
    </View>
  );
};

/** The time as a clock face, in numbers and in words, with the day and date. */
export const Clock = () => {
  const now = useNow('minute');
  const { time, half, said } = clockTime(now);
  return (
    <View
      style={styles.row}
      accessible
      role="img"
      aria-label={`It’s ${said}, ${dayAndPart(now)}, ${shortDate(now)}`}
    >
      <Face size={148} />
      <View style={styles.words}>
        <View style={styles.time}>
          <Txt capped kind="title" colour={FIELD.Today.ink} style={styles.digits}>
            {time}
          </Txt>
          <Txt capped kind="strong" colour={FIELD.Today.ink}>
            {half}
          </Txt>
        </View>
        <Txt capped kind="h3" colour={FIELD.Today.ink}>
          {dayAndPart(now)}
        </Txt>
        <Txt capped colour={FIELD.Today.ink}>
          {shortDate(now)}
        </Txt>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  words: { flex: 1 },
  time: { flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' },
  digits: { fontVariant: ['tabular-nums'] },
});
