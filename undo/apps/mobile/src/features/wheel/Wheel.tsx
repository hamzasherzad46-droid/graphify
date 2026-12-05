import { forwardRef, useEffect, useImperativeHandle, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  runOnUI,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import type { WheelSegmentDto } from '@undo/shared';
import { fonts, palette, useColors } from '../../ui/theme';

/** Free-spin speed in degrees per millisecond (about 2.8 turns a second). */
const SPIN_SPEED = 1;
/** Ease-in from rest that ends exactly at SPIN_SPEED (quadratic: speed at the end = 2 × degrees / ms). */
const RAMP = { degrees: 200, ms: 400 };
/** Full turns (at least) between learning the result and stopping, so the stop is never abrupt. */
const MIN_LANDING_DEGREES = 1150;
/** Slices shown before the first spin, when nobody has been picked yet. */
const BLANK_SLICES = 8;

const SLICE_COLOURS = [
  { fill: palette.cobalt, text: palette.white },
  { fill: palette.lime, text: palette.ink },
  { fill: palette.flare, text: palette.ink },
  { fill: palette.ink, text: palette.white },
  { fill: palette.cobaltLight, text: palette.ink },
  { fill: palette.paperRaised, text: palette.ink },
];

function sliceColour(i: number, n: number) {
  let k = i % SLICE_COLOURS.length;
  // Never give the last slice the same colour as the first one it touches.
  if (n > 1 && i === n - 1 && k === 0) k = 2;
  return SLICE_COLOURS[k]!;
}

/** Point on a circle, measuring angles clockwise from 12 o'clock. */
function point(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180;
  return { x: cx + r * Math.sin(rad), y: cy - r * Math.cos(rad) };
}

function shorten(label: string, max: number) {
  return label.length > max ? `${label.slice(0, max - 1).trimEnd()}…` : label;
}

/** Wheel rotation that puts the given angle on the wheel under the pointer at the top. */
function restingRotation(index: number, count: number, jitter = 0) {
  'worklet';
  const seg = 360 / count;
  return 360 - ((index + 0.5) * seg + jitter * seg);
}

export interface WheelHandle {
  /** Starts turning straight away, before the server has answered. */
  start(): void;
  /** Slows down smoothly and stops on slice `index`. Resolves when the wheel is still. */
  land(index: number, count: number): Promise<void>;
  /** Slows to a stop anywhere (the spin failed or nobody fits). */
  stop(): Promise<void>;
  /** Shows the wheel at rest on a slice without animating (restoring an earlier result). */
  restAt(index: number, count: number): void;
}

interface WheelProps {
  size: number;
  segments: WheelSegmentDto[];
  /** Slice the wheel stopped on; the others dim. */
  winner: number | null;
  onTick?: () => void;
}

export const Wheel = forwardRef<WheelHandle, WheelProps>(function Wheel({ size, segments, winner, onTick }, ref) {
  const c = useColors();
  const reduceMotion = useReducedMotion();
  const rotation = useSharedValue(0);
  const pointer = useSharedValue(0);
  const spinning = useSharedValue(false);
  const count = segments.length > 0 ? segments.length : BLANK_SLICES;
  const sliceDeg = useSharedValue(360 / count);

  useEffect(() => {
    sliceDeg.value = 360 / count;
  }, [count, sliceDeg]);

  // Each time a slice boundary passes the pointer: a tick, a haptic, and a flick of the pointer.
  const tick = () => onTick?.();
  useAnimatedReaction(
    () => Math.floor(rotation.value / sliceDeg.value),
    (now, prev) => {
      if (prev === null || now <= prev || !spinning.value) return;
      pointer.value = withSequence(withTiming(-16, { duration: 30 }), withSpring(0, { damping: 9, stiffness: 320 }));
      runOnJS(tick)();
    },
  );

  useImperativeHandle(
    ref,
    () => ({
      start() {
        if (reduceMotion) return;
        runOnUI(() => {
          'worklet';
          cancelAnimation(rotation);
          spinning.value = true;
          const from = rotation.value;
          rotation.value = withSequence(
            withTiming(from + RAMP.degrees, { duration: RAMP.ms, easing: Easing.in(Easing.quad) }),
            withRepeat(
              withTiming(from + RAMP.degrees + 360, { duration: 360 / SPIN_SPEED, easing: Easing.linear }),
              -1,
              false,
            ),
          );
        })();
      },
      land(index, n) {
        // Land inside the middle 60% of the slice: no teasing near-misses on the edge.
        const jitter = (Math.random() - 0.5) * 0.6;
        if (reduceMotion) {
          cancelAnimation(rotation);
          rotation.value = restingRotation(index, n, jitter);
          return Promise.resolve();
        }
        return new Promise<void>((resolve) => {
          runOnUI(() => {
            'worklet';
            cancelAnimation(rotation);
            const current = rotation.value;
            const target = restingRotation(index, n, jitter);
            let distance = (((target - current) % 360) + 360) % 360;
            while (distance < MIN_LANDING_DEGREES) distance += 360;
            // A cubic ease-out starts at 3 × distance / duration: match the free-spin speed so
            // the wheel never jolts, then let friction take it down to rest.
            const duration = (3 * distance) / SPIN_SPEED;
            rotation.value = withTiming(current + distance, { duration, easing: Easing.out(Easing.cubic) }, () => {
              spinning.value = false;
              runOnJS(resolve)();
            });
          })();
        });
      },
      stop() {
        return new Promise<void>((resolve) => {
          runOnUI(() => {
            'worklet';
            cancelAnimation(rotation);
            if (!spinning.value) {
              runOnJS(resolve)();
              return;
            }
            const duration = 1200;
            rotation.value = withTiming(
              rotation.value + (SPIN_SPEED * duration) / 3,
              { duration, easing: Easing.out(Easing.cubic) },
              () => {
                spinning.value = false;
                runOnJS(resolve)();
              },
            );
          })();
        });
      },
      restAt(index, n) {
        cancelAnimation(rotation);
        spinning.value = false;
        rotation.value = restingRotation(index, n);
      },
    }),
    [reduceMotion, rotation, spinning],
  );

  const wheelStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }] }));
  const pointerStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${pointer.value}deg` }] }));

  const r = size / 2;
  const rim = r - 4;
  const slices = useMemo(() => {
    const seg = 360 / count;
    return Array.from({ length: count }, (_, i) => {
      const a0 = i * seg;
      const a1 = (i + 1) * seg;
      const p0 = point(r, r, rim, a0);
      const p1 = point(r, r, rim, a1);
      const path = count === 1 ? null : `M ${r} ${r} L ${p0.x} ${p0.y} A ${rim} ${rim} 0 ${seg > 180 ? 1 : 0} 1 ${p1.x} ${p1.y} Z`;
      return { i, path, centre: a0 + seg / 2, colour: sliceColour(i, count), peg: point(r, r, rim - 7, a0) };
    });
  }, [count, r, rim]);

  const fontSize = count > 6 ? 12 : 14;
  const maxChars = count > 6 ? 12 : 14;
  const labels = segments.map((s) => s.label);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={
        segments.length === 0
          ? 'Discovery wheel. It fills with people when you spin.'
          : `Discovery wheel with ${segments.length} ${segments.length === 1 ? 'person' : 'people'}: ${labels.join(', ')}${
              winner !== null && segments[winner] ? `. It stopped on ${segments[winner]!.label}.` : ''
            }`
      }
      style={{ width: size, height: size + 18, alignItems: 'center' }}
    >
      <Animated.View style={[{ width: size, height: size, marginTop: 18 }, wheelStyle]}>
        <Svg width={size} height={size}>
          <Circle cx={r} cy={r} r={r - 1} fill={c.text} />
          {slices.map((s) => {
            const label = segments[s.i]?.label;
            const dim = winner !== null && winner !== s.i;
            return (
              <G key={s.i}>
                {s.path ? <Path d={s.path} fill={s.colour.fill} /> : <Circle cx={r} cy={r} r={rim} fill={s.colour.fill} />}
                {label ? (
                  <G rotation={s.centre} origin={`${r}, ${r}`}>
                    <SvgText
                      x={r}
                      y={r - rim * 0.64}
                      fill={s.colour.text}
                      fontSize={fontSize}
                      fontFamily={fonts.textSemibold}
                      textAnchor="middle"
                    >
                      {shorten(label, maxChars)}
                    </SvgText>
                  </G>
                ) : null}
                {s.path && dim ? <Path d={s.path} fill={c.background} opacity={0.62} /> : null}
              </G>
            );
          })}
          {count > 1 ? slices.map((s) => <Circle key={`peg${s.i}`} cx={s.peg.x} cy={s.peg.y} r={3} fill={c.text} />) : null}
          <Circle cx={r} cy={r} r={r * 0.17} fill={palette.ink} stroke={palette.paper} strokeWidth={3} />
          <Circle cx={r} cy={r} r={r * 0.055} fill={palette.flare} />
        </Svg>
      </Animated.View>
      {/* The pointer stays still at 12 o'clock; it flicks as each slice passes. */}
      <Animated.View
        style={[
          { position: 'absolute', top: 0, width: 30, height: 38, alignItems: 'center', transformOrigin: '50% 8px' },
          pointerStyle,
        ]}
      >
        <Svg width={30} height={38} viewBox="0 0 30 38">
          <Path d="M3 6 a12 12 0 0 1 24 0 L15 36 Z" fill={c.text} stroke={c.background} strokeWidth={2} />
          <Circle cx={15} cy={8} r={4.5} fill={palette.flare} />
        </Svg>
      </Animated.View>
    </View>
  );
});
