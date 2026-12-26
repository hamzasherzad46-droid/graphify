import { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import { clockTime, dayAndPart, longDate } from '../lib/dates';
import { useNow } from '../lib/useNow';
import { Txt } from './text';
import { colour } from './theme';

const MARKS = Array.from({ length: 12 }, (_, i) => i * 30);

const Hand = ({ turn, from = 0, length, width, ink }: { turn: number; from?: number; length: number; width: number; ink: string }) => (
  <Line
    x1={100}
    y1={100 + from}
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
    <Svg width={size} height={size} viewBox="0 0 200 200">
      <Circle cx={100} cy={100} r={100} fill={colour.main} />
      {MARKS.map((turn) => (
        <Line
          key={turn}
          x1={100}
          y1={16}
          x2={100}
          y2={turn % 90 === 0 ? 34 : 24}
          stroke={colour.onMain}
          strokeWidth={turn % 90 === 0 ? 8 : 5}
          strokeLinecap="round"
          transform={`rotate(${turn} 100 100)`}
        />
      ))}
      <Hand turn={(now.getHours() % 12) * 30 + minutes / 2} length={40} width={13} ink={colour.onMain} />
      <Hand turn={minutes * 6} length={62} width={9} ink={colour.onMain} />
      {still ? null : <Hand turn={now.getSeconds() * 6} from={16} length={68} width={4} ink={colour.accent} />}
      <Circle cx={100} cy={100} r={9} fill={colour.accent} />
    </Svg>
  );
};

/** The time in large numbers, with a small clock beside it. */
export const Clock = () => {
  const now = useNow('minute');
  const { time, half, said } = clockTime(now);
  return (
    <View style={styles.row} accessible role="img" aria-label={`It’s ${said}, ${dayAndPart(now)}, ${longDate(now)}`}>
      <View style={styles.words}>
        <View style={styles.time}>
          <Txt capped kind="time" style={styles.digits}>
            {time}
          </Txt>
          <Txt capped kind="h3">
            {half}
          </Txt>
        </View>
        <Txt capped>{longDate(now)}</Txt>
      </View>
      <View aria-hidden importantForAccessibility="no-hide-descendants">
        <Face size={96} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  words: { flex: 1 },
  time: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  digits: { fontVariant: ['tabular-nums'] },
});
