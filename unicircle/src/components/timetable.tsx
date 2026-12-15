import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { router } from 'expo-router';
import { PressableScale } from './ui';
import { moduleById, useApp } from '@/store';
import { colors, mode, radius } from '@/lib/theme';
import { minutesOf } from '@/lib/date';
import type { ClassSession } from '@/data/types';

/**
 * A printed-style timetable: days down the side, hours across the top, classes drawn to scale.
 * Classes that overlap sit in lanes, so nothing is ever hidden behind something else.
 */

const HOUR = 96; // px per hour
const LANE = 66; // row height for a day with no clashes
const MINI = 38; // lane height when classes overlap
const HEAD = 32; // hour header
const LABEL = 56; // day column

export type TimetableRow = {
  key: string;
  label?: string;
  /** Draw the now line and fade finished classes on this row. */
  today?: boolean;
  /** Shade the row, as a printed timetable marks today. */
  highlight?: boolean;
  classes: ClassSession[];
};

const pad = (n: number) => String(n).padStart(2, '0');

/** Blend two #RRGGBB colours: t = 0 gives a, 1 gives b. Keeps blocks opaque on any row shade. */
function mix(a: string, b: string, t: number) {
  if (a.length !== 7 || b.length !== 7) return b;
  const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0');
  return `#${[0, 1, 2].map((i) => hex(p(a, i) + (p(b, i) - p(a, i)) * t)).join('')}`;
}

/**
 * Lay out one day. Classes that overlap form a cluster and share the row's height in lanes;
 * everything else gets the full height. A row only grows (a little) when a cluster needs it.
 */
function layout(classes: ClassSession[]) {
  const span = (c: ClassSession) => {
    const start = minutesOf(c.start);
    return [start, Math.max(start + 15, minutesOf(c.end))];
  };
  const sorted = [...classes].sort((a, b) => span(a)[0] - span(b)[0] || span(b)[1] - span(a)[1]);
  const clusters: ClassSession[][] = [];
  let end = -1;
  for (const c of sorted) {
    const [a, b] = span(c);
    if (!clusters.length || a >= end) clusters.push([]);
    clusters[clusters.length - 1].push(c);
    end = clusters[clusters.length - 1].length === 1 ? b : Math.max(end, b);
  }
  const pos: Record<string, { lane: number; of: number }> = {};
  let height = LANE;
  for (const cl of clusters) {
    const ends: number[] = [];
    for (const c of cl) {
      const [a, b] = span(c);
      let i = ends.findIndex((e) => e <= a);
      if (i === -1) i = ends.push(0) - 1;
      ends[i] = b;
      pos[c.id] = { lane: i, of: 0 };
    }
    for (const c of cl) pos[c.id].of = ends.length;
    if (ends.length > 1) height = Math.max(height, ends.length * MINI);
  }
  return { pos, height };
}

/** Hours to show for a week: the usual 09–17 working day, stretched to fit early or late classes. */
export function weekHours(classes: ClassSession[]): [number, number] {
  let a = 9;
  let b = 17;
  for (const c of classes) {
    a = Math.min(a, Math.floor(minutesOf(c.start) / 60));
    b = Math.max(b, Math.ceil(minutesOf(c.end) / 60));
  }
  return [Math.max(0, a), Math.min(24, Math.max(b, a + 1))];
}

/** Hours to show for one day: just the span of its classes, at least four hours wide. */
export function dayHours(classes: ClassSession[]): [number, number] {
  if (!classes.length) return [9, 17];
  const a = Math.min(...classes.map((c) => Math.floor(minutesOf(c.start) / 60)));
  const b = Math.max(...classes.map((c) => Math.ceil(minutesOf(c.end) / 60)));
  return [Math.max(0, Math.min(a, 24 - 4)), Math.min(24, Math.max(b, a + 4))];
}

export function Timetable({
  rows,
  now,
  hours,
  focus,
  focusKey = 'start',
  flash,
  showLabels = true,
}: {
  rows: TimetableRow[];
  now: Date;
  hours: [number, number];
  /** Minute of the day to scroll to, e.g. the next class. */
  focus?: number;
  /** Scroll to `focus` again whenever this changes. */
  focusKey?: string;
  /** A class to point out (just added). */
  flash?: string | null;
  showLabels?: boolean;
}) {
  const [h0, h1] = hours;
  const width = (h1 - h0) * HOUR;
  const x = (min: number) => ((min - h0 * 60) / 60) * HOUR;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const nowShown = rows.some((r) => r.today) && nowMin >= h0 * 60 && nowMin <= h1 * 60;
  const laid = rows.map((r) => ({ ...r, ...layout(r.classes) }));
  const shade = mode === 'dark' ? mix(colors.surface, colors.surfaceAlt, 0.7) : mix(colors.surface, colors.blueSoft, 0.45);
  const cols = Array.from({ length: h1 - h0 }, (_, i) => h0 + i);

  const scroll = useRef<ScrollViewInstance>(null);
  const [view, setView] = useState(0);
  const lastKey = useRef<string | null>(null);
  useEffect(() => {
    if (!view || focus === undefined) return;
    const animated = lastKey.current !== null;
    lastKey.current = focusKey;
    // Start half an hour before the focus, or earlier still so a class already under way isn't cut in half.
    const edge = focus - 30;
    let from = edge;
    for (const c of rows.flatMap((r) => r.classes)) {
      const a = minutesOf(c.start);
      if (a < edge && minutesOf(c.end) > edge && focus - a <= 90) from = Math.min(from, a - 10);
    }
    const target = Math.max(0, Math.min(width - view, x(from)));
    const t = setTimeout(() => scroll.current?.scrollTo({ x: target, animated }), 0);
    return () => clearTimeout(t);
    // Only on first layout and when asked to (focusKey), never while someone is scrolling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, focusKey]);

  return (
    <View style={{ flexDirection: 'row', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, overflow: 'hidden' }}>
      {showLabels && (
        <View style={{ width: LABEL, borderRightWidth: 1, borderRightColor: colors.border }}>
          <View style={{ height: HEAD, borderBottomWidth: 1, borderBottomColor: colors.border }} />
          {laid.map((r, i) => (
            <View
              key={r.key}
              style={{
                height: r.height,
                justifyContent: 'center',
                paddingLeft: 14,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: colors.border,
                backgroundColor: r.highlight ? shade : undefined,
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: r.highlight ? '700' : '600', color: r.highlight ? colors.blue : colors.textMuted }}>{r.label}</Text>
            </View>
          ))}
        </View>
      )}

      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        onLayout={(e) => setView(e.nativeEvent.layout.width)}
        style={{ flex: 1 }}
        accessibilityLabel="Timetable"
      >
        <View style={{ width }}>
          {/* Hour header */}
          <View style={{ height: HEAD, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            {cols.map((h) => (
              <View key={h} style={{ position: 'absolute', left: x(h * 60), top: 0, bottom: 0, width: HOUR, borderLeftWidth: h === h0 ? 0 : 1, borderLeftColor: colors.border }}>
                {!(nowShown && Math.abs(x(nowMin) - x(h * 60) - 26) < 44) && (
                  <Text style={{ position: 'absolute', left: 8, top: 8, fontSize: 12, fontWeight: '600', color: colors.textFaint, fontVariant: ['tabular-nums'] }}>{pad(h)}:00</Text>
                )}
              </View>
            ))}
            {nowShown && (
              <View style={{ position: 'absolute', left: Math.max(2, Math.min(width - 48, x(nowMin) - 23)), top: 6, width: 46, height: 20, borderRadius: 5, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
                  {pad(now.getHours())}:{pad(now.getMinutes())}
                </Text>
              </View>
            )}
          </View>

          {/* Day rows */}
          {laid.map((r, i) => (
            <View key={r.key} style={{ height: r.height, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, backgroundColor: r.highlight ? shade : undefined }}>
              {cols.slice(1).map((h) => (
                <View key={h} pointerEvents="none" style={{ position: 'absolute', left: x(h * 60), top: 0, bottom: 0, width: 1, backgroundColor: colors.border }} />
              ))}
              {r.classes.map((c) => {
                const start = minutesOf(c.start);
                const end = Math.max(start + 15, minutesOf(c.end));
                const slot = r.height / r.pos[c.id].of;
                return (
                  <Block
                    key={c.id}
                    c={c}
                    left={x(start) + 2}
                    width={x(end) - x(start) - 4}
                    top={r.pos[c.id].lane * slot + 3}
                    height={slot - 6}
                    past={!!r.today && nowMin >= end}
                    live={!!r.today && nowMin >= start && nowMin < end}
                    added={flash === c.id}
                  />
                );
              })}
              {r.today && nowShown && <View pointerEvents="none" style={{ position: 'absolute', left: x(nowMin) - 1, top: 0, bottom: 0, width: 2, backgroundColor: colors.danger }} />}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function Block({ c, left, width, top, height, past, live, added }: { c: ClassSession; left: number; width: number; top: number; height: number; past: boolean; live: boolean; added: boolean }) {
  const s = useApp();
  const m = moduleById(s, c.moduleId);
  const narrow = width < 64;
  // Short blocks (clashing classes) show the title on one line; taller ones add the room.
  const lines = narrow ? 1 : height >= 80 ? 3 : height >= 56 ? 2 : 1;
  const showRoom = !narrow && height >= 50;
  // A just-added class gets a green outline that fades in, holds, then fades out.
  const glow = useRef(new Animated.Value(added ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(glow, { toValue: added ? 1 : 0, duration: added ? 320 : 700, easing: Easing.inOut(Easing.quad), useNativeDriver: false }).start();
  }, [added, glow]);
  const bg = mix(colors.surface, m.color, mode === 'dark' ? 0.26 : 0.13);

  return (
    <Animated.View style={{ position: 'absolute', left, top, width, height, opacity: past ? glow.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) : 1 }}>
      <PressableScale
        onPress={() => router.push(`/class/${c.id}`)}
        accessibilityRole="button"
        accessibilityLabel={`${c.title}, ${c.start} to ${c.end}${c.room ? `, ${c.room}` : ''}`}
        scaleTo={0.97}
        style={{ flex: 1, borderRadius: 6, backgroundColor: bg, borderLeftWidth: 3, borderLeftColor: m.color, paddingHorizontal: narrow ? 5 : 8, paddingVertical: 5, justifyContent: showRoom ? 'flex-start' : 'center', overflow: 'hidden' }}
      >
        {live && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 6, borderWidth: 1.5, borderColor: m.color }]} />}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 6, borderWidth: 2, borderColor: colors.success, opacity: glow }]} />
        <Text numberOfLines={lines} style={{ fontSize: 13, lineHeight: 16, fontWeight: '600', color: colors.ink }}>
          {c.title}
        </Text>
        {showRoom && (
          <Text numberOfLines={1} style={{ fontSize: 12, lineHeight: 15, color: colors.textMuted, marginTop: 2 }}>
            {c.room}
          </Text>
        )}
      </PressableScale>
    </Animated.View>
  );
}
