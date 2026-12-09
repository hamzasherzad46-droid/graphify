import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { PanResponder, Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import type { WheelSegmentDto } from '@undo/shared';
import { fonts, palette, useColors } from '../../ui/theme';

/**
 * The motion is worked out frame by frame (not chained timing animations), so the speed never
 * jumps: it speeds up to CRUISE, and the landing always starts at whatever speed it has then.
 */
/** Full speed in degrees per millisecond (about three turns a second). */
const CRUISE = 1.1;
/** Speeding up (or slowing from a hard flick) to CRUISE takes about 300 ms from rest. */
const ACCEL = CRUISE / 300;
/** The fastest a flick can start it. */
const MAX_FLICK = 2.4;
/** Slower than this when the finger lifts, and the wheel goes back instead of spinning. */
export const FLICK_MIN = 0.3;
/** Landing curve: position = 1 − (1 − t)^EASE. Starts at the current speed, ends perfectly still. */
const EASE = 2.6;
/** The landing takes at least this long at full speed (up to one more turn on top: 1.7–2.55 s). */
const LAND_MS = 1700;
/** Slowing to a stop anywhere (the spin failed, or nobody fits). */
const STOP_MS = 800;
/** Slices shown before the first spin, when nobody has been picked yet. */
const BLANK_SLICES = 8;

/** The pointer's flick back as each slice passes: quick, one small bounce. (Mass is given: Reanimated 4 defaults it to 4.) */
const POINTER_SPRING = { mass: 1, damping: 14, stiffness: 400 };

const MODE_REST = 0;
const MODE_CRUISE = 1;
const MODE_LANDING = 2;
const MODE_LAND_NEXT = 3;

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

/** Wheel rotation (0–360) that puts the given slice under the pointer at the top. */
function restingRotation(index: number, count: number, jitter = 0) {
  const seg = 360 / count;
  return (((360 - ((index + 0.5) * seg + jitter * seg)) % 360) + 360) % 360;
}

export interface WheelHandle {
  /** Starts turning straight away, before the server has answered; `velocity` (°/ms) carries on a flick. */
  start(velocity?: number): void;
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
  /** Whether a flick may start a spin now (not spinning, spins left). */
  canSpin: boolean;
  onTick?: () => void;
  /** The wheel was flicked hard enough to spin, at `velocity` °/ms (negative is anticlockwise). */
  onFlick?: (velocity: number) => void;
  /** A finger is turning the wheel (so the page shouldn't scroll). */
  onDragging?: (dragging: boolean) => void;
}

const WheelInner = forwardRef<WheelHandle, WheelProps>(function Wheel(
  { size, segments, winner, canSpin, onTick, onFlick, onDragging },
  ref,
) {
  const c = useColors();
  const reduceMotion = useReducedMotion();
  const rotation = useSharedValue(0);
  /** Where the wheel last came to rest; a drag that isn't a flick goes back there. */
  const rest = useSharedValue(0);
  const velocity = useSharedValue(0);
  const direction = useSharedValue(1);
  const mode = useSharedValue(MODE_REST);
  /** Ticks (sound, haptic, pointer flick) only while spinning or being turned by hand. */
  const ticking = useSharedValue(false);
  const pointer = useSharedValue(0);
  const count = segments.length > 0 ? segments.length : BLANK_SLICES;
  const sliceDeg = useSharedValue(360 / count);
  // The landing: a target (NaN = anywhere), then the curve worked out on the first landing frame.
  const landTarget = useSharedValue(0);
  const landMinMs = useSharedValue(LAND_MS);
  const landFrom = useSharedValue(0);
  const landDistance = useSharedValue(0);
  const landStart = useSharedValue(0);
  const landDuration = useSharedValue(1);
  const settled = useRef<(() => void) | null>(null);

  useEffect(() => {
    sliceDeg.value = 360 / count;
  }, [count, sliceDeg]);

  // Latest callbacks without re-rendering the wheel when the screen re-renders.
  const props = useRef({ onTick, onFlick, onDragging, canSpin });
  props.current = { onTick, onFlick, onDragging, canSpin };

  const tick = useCallback(() => props.current.onTick?.(), []);
  useAnimatedReaction(
    () => Math.floor(rotation.value / sliceDeg.value),
    (now, prev) => {
      if (prev === null || now === prev || !ticking.value) return;
      // The pointer flicks against the way the wheel turns.
      const away = now > prev ? -16 : 16;
      pointer.value = withSequence(withTiming(away, { duration: 30 }), withSpring(0, POINTER_SPRING));
      runOnJS(tick)();
    },
    [tick],
  );

  const frameRef = useRef<{ setActive: (active: boolean) => void } | null>(null);
  const onSettled = useCallback(() => {
    frameRef.current?.setActive(false);
    const done = settled.current;
    settled.current = null;
    done?.();
  }, []);

  const frame = useFrameCallback((info) => {
    'worklet';
    // A long gap (the app was in the background) shouldn't make the wheel leap.
    const dt = Math.min(info.timeSincePreviousFrame ?? 16, 50);
    if (mode.value === MODE_CRUISE) {
      const v = velocity.value;
      const target = CRUISE * direction.value;
      const next = v < target ? Math.min(target, v + ACCEL * dt) : Math.max(target, v - ACCEL * dt);
      velocity.value = next;
      rotation.value += ((v + next) / 2) * dt;
      return;
    }
    if (mode.value === MODE_LAND_NEXT) {
      const v0 = Math.max(Math.abs(velocity.value), 0.2);
      const from = rotation.value;
      // At least landMinMs long at this speed; then on to the target if there is one.
      let d = (v0 * landMinMs.value) / EASE;
      if (!Number.isNaN(landTarget.value)) {
        const gap = direction.value > 0 ? landTarget.value - from : from - landTarget.value;
        let exact = ((gap % 360) + 360) % 360;
        while (exact < d) exact += 360;
        d = exact;
      }
      landFrom.value = from;
      landDistance.value = d * direction.value;
      // An ease-out of power EASE starts at EASE × distance / duration: equal to v0, so no jolt.
      landDuration.value = (EASE * d) / v0;
      landStart.value = info.timestamp - dt;
      mode.value = MODE_LANDING;
    }
    if (mode.value === MODE_LANDING) {
      const t = Math.min(1, (info.timestamp - landStart.value) / landDuration.value);
      rotation.value = landFrom.value + landDistance.value * (1 - Math.pow(1 - t, EASE));
      if (t >= 1) {
        mode.value = MODE_REST;
        velocity.value = 0;
        ticking.value = false;
        rest.value = rotation.value;
        runOnJS(onSettled)();
      }
    }
  }, false);
  frameRef.current = frame;

  const beginLanding = useCallback(
    (target: number, minMs: number) =>
      new Promise<void>((resolve) => {
        settled.current?.();
        settled.current = resolve;
        landTarget.value = target;
        landMinMs.value = minMs;
        mode.value = MODE_LAND_NEXT;
        frame.setActive(true);
      }),
    [frame, landMinMs, landTarget, mode],
  );

  useImperativeHandle(
    ref,
    () => ({
      start(v = 0) {
        if (reduceMotion) return;
        cancelAnimation(rotation);
        const fling = Math.max(-MAX_FLICK, Math.min(MAX_FLICK, v));
        if (fling !== 0) {
          // A flick sets the direction and the starting speed.
          direction.value = fling < 0 ? -1 : 1;
          velocity.value = fling;
        } else if (mode.value === MODE_REST) {
          direction.value = 1;
          velocity.value = 0;
        } // Otherwise it's still moving: carry on in the same direction at the same speed.
        ticking.value = true;
        mode.value = MODE_CRUISE;
        frame.setActive(true);
      },
      land(index, n) {
        // Land inside the middle 60% of the slice: no teasing near-misses on the edge.
        const target = restingRotation(index, n, (Math.random() - 0.5) * 0.6);
        if (reduceMotion || mode.value === MODE_REST) {
          cancelAnimation(rotation);
          mode.value = MODE_REST;
          rotation.value = target;
          rest.value = target;
          return Promise.resolve();
        }
        return beginLanding(target, LAND_MS);
      },
      stop() {
        if (mode.value === MODE_REST) return Promise.resolve();
        return beginLanding(Number.NaN, STOP_MS);
      },
      restAt(index, n) {
        cancelAnimation(rotation);
        frame.setActive(false);
        mode.value = MODE_REST;
        ticking.value = false;
        rotation.value = restingRotation(index, n);
        rest.value = rotation.value;
      },
    }),
    [beginLanding, direction, frame, mode, reduceMotion, rest, rotation, ticking, velocity],
  );

  // Turning the wheel by hand: it follows the finger; a flick spins it, anything slower goes back.
  const r = size / 2;
  const geometry = useRef({ r });
  geometry.current = { r };
  const drag = useRef({ cx: 0, cy: 0, last: 0, turned: 0, from: 0, samples: [] as Array<{ t: number; rot: number }> });
  const responder = useMemo(() => {
    const angleOf = (x: number, y: number) => {
      const d = drag.current;
      return (Math.atan2(x - d.cx, d.cy - y) * 180) / Math.PI;
    };
    const near = (x: number, y: number) => Math.hypot(x - drag.current.cx, y - drag.current.cy) < geometry.current.r * 0.15;
    const end = () => {
      const d = drag.current;
      ticking.value = false;
      props.current.onDragging?.(false);
      const now = Date.now();
      const recent = d.samples.filter((s) => now - s.t <= 100);
      let v = 0;
      if (recent.length >= 2) {
        const a = recent[0]!;
        const b = recent[recent.length - 1]!;
        // A finger that stopped before lifting isn't a flick.
        if (b.t - a.t >= 16 && now - b.t < 80) v = (b.rot - a.rot) / (b.t - a.t);
      }
      if (Math.abs(v) >= FLICK_MIN && props.current.canSpin) {
        props.current.onFlick?.(v);
        return;
      }
      // Back to where it rested, the short way round.
      const back = rest.value + 360 * Math.round((rotation.value - rest.value) / 360);
      rest.value = back;
      rotation.value = withTiming(back, { duration: 380, easing: Easing.out(Easing.cubic) });
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => mode.value === MODE_REST,
      onMoveShouldSetPanResponder: () => mode.value === MODE_REST,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (e) => {
        cancelAnimation(rotation);
        const { locationX, locationY, pageX, pageY } = e.nativeEvent;
        const d = drag.current;
        d.cx = pageX - locationX + geometry.current.r;
        d.cy = pageY - locationY + geometry.current.r;
        d.last = angleOf(pageX, pageY);
        d.turned = 0;
        d.from = rotation.value;
        d.samples = [{ t: Date.now(), rot: rotation.value }];
        ticking.value = true;
        props.current.onDragging?.(true);
      },
      onPanResponderMove: (_e, g) => {
        const d = drag.current;
        if (near(g.moveX, g.moveY)) return;
        const a = angleOf(g.moveX, g.moveY);
        let step = a - d.last;
        if (step > 180) step -= 360;
        if (step < -180) step += 360;
        d.last = a;
        d.turned += step;
        rotation.value = d.from + d.turned;
        const t = Date.now();
        d.samples.push({ t, rot: rotation.value });
        if (d.samples.length > 12) d.samples.shift();
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  }, [mode, rest, rotation, ticking]);

  const wheelStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }] }));
  const pointerStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${pointer.value}deg` }] }));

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

  const labels = useMemo(() => segments.map((s) => s.label), [segments]);
  // Pegs and the hub sit on top of everything, the dimming included.
  const hub = useMemo(
    () => (
      <>
        {count > 1 ? slices.map((s) => <Circle key={`peg${s.i}`} cx={s.peg.x} cy={s.peg.y} r={3} fill={c.text} />) : null}
        <Circle cx={r} cy={r} r={r * 0.17} fill={palette.ink} stroke={palette.paper} strokeWidth={3} />
        <Circle cx={r} cy={r} r={r * 0.055} fill={palette.flare} />
      </>
    ),
    [c.text, count, r, slices],
  );
  // The face only redraws when the people on it change, not on every screen update.
  const face = useMemo(() => {
    const fontSize = count > 6 ? 12 : 14;
    const maxChars = count > 6 ? 12 : 14;
    return (
      <Svg width={size} height={size}>
        <Circle cx={r} cy={r} r={r - 1} fill={c.text} />
        {slices.map((s) => {
          const label = labels[s.i];
          return (
            <G key={s.i}>
              {s.path ? <Path d={s.path} fill={s.colour.fill} /> : <Circle cx={r} cy={r} r={rim} fill={s.colour.fill} />}
              {label ? (
                <G rotation={s.centre} origin={`${r}, ${r}`}>
                  <SvgText x={r} y={r - rim * 0.64} fill={s.colour.text} fontSize={fontSize} fontFamily={fonts.textSemibold} textAnchor="middle">
                    {shorten(label, maxChars)}
                  </SvgText>
                </G>
              ) : null}
            </G>
          );
        })}
        {hub}
      </Svg>
    );
  }, [c.text, count, hub, labels, r, rim, size, slices]);

  const webTouch = (Platform.OS === 'web' ? { touchAction: 'none', cursor: 'grab' } : {}) as ViewStyle;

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
        {face}
        {winner !== null && count > 1 ? (
          // The slices it didn't stop on fade back, so the winner stands out.
          <Animated.View key={`dim${winner}`} entering={FadeIn.duration(320)} pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width={size} height={size}>
              {slices.map((s) => (s.i !== winner && s.path ? <Path key={s.i} d={s.path} fill={c.background} opacity={0.62} /> : null))}
              {hub}
            </Svg>
          </Animated.View>
        ) : null}
      </Animated.View>
      {/* Touch area over the wheel for turning it by hand. */}
      <View {...responder.panHandlers} testID="wheel-touch" style={[{ position: 'absolute', top: 18, left: 0, width: size, height: size, borderRadius: r }, webTouch]} />
      {/* The pointer stays still at 12 o'clock; it flicks as each slice passes. */}
      <Animated.View
        pointerEvents="none"
        style={[{ position: 'absolute', top: 0, width: 30, height: 38, alignItems: 'center', transformOrigin: '50% 8px' }, pointerStyle]}
      >
        <Svg width={30} height={38} viewBox="0 0 30 38">
          <Path d="M3 6 a12 12 0 0 1 24 0 L15 36 Z" fill={c.text} stroke={c.background} strokeWidth={2} />
          <Circle cx={15} cy={8} r={4.5} fill={palette.flare} />
        </Svg>
      </Animated.View>
    </View>
  );
});

/** Only redraws when its own props change, so screen updates during a spin don't cost frames. */
export const Wheel = memo(WheelInner);
