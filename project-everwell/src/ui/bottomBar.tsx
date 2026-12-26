import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { openTab, type Tab, TABS, useRoute, WHOLE } from '../nav/nav';
import { setLive, useLive } from '../state/live';
import { Icon } from './icon';
import type { IconName } from './icons';
import { Button, Press } from './press';
import { Txt } from './text';
import { colour, MARGIN, RADIUS, RADIUS_SMALL, type, WIDTH } from './theme';

/** The five tabs. They step aside while someone is part-way through something, or being asked a question. */
export const BottomBar = () => {
  const insets = useSafeAreaInsets();
  const { root, top } = useRoute();
  const notice = useLive((live) => live.notice);
  const asking = useLive((live) => live.dialog !== null);
  const narrow = useWindowDimensions().width < 380;
  const tabs = root !== 'Setup' && !WHOLE.has(top) && !asking;
  const close = () => setLive({ notice: null });

  return (
    <View style={styles.bar}>
      {notice && !asking ? (
        <View style={[styles.notice, tabs ? null : { marginBottom: insets.bottom + 12 }]} accessibilityLiveRegion="polite">
          <Txt kind="strong" capped colour={colour.onMain} style={styles.grow}>
            {notice.text}
          </Txt>
          <Button
            kind="onDark"
            label={notice.run ? (notice.label ?? 'Undo') : 'Close'}
            onPress={() => {
              notice.run?.();
              close();
            }}
            style={styles.small}
          />
        </View>
      ) : null}
      {tabs ? (
        <View style={[styles.panel, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          <View style={styles.tabs} role="tablist">
            {TABS.map((tab) => (
              <TabButton key={tab.id} {...tab} active={root === tab.id} narrow={narrow} />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
};

interface TabProps {
  id: Tab;
  label: string;
  icon: IconName;
  active: boolean;
  /** On a small phone the five names only fit at their normal size. */
  narrow: boolean;
}

/** The tab you're in has a filled patch and heavier words, so it doesn't depend on seeing the colour. */
const TabButton = ({ id, label, icon, active, narrow }: TabProps) => (
  <Press
    onPress={() => openTab(id)}
    accessibilityRole="tab"
    accessibilityState={{ selected: active }}
    aria-selected={active}
    style={styles.tab}
  >
    <View style={[styles.patch, active && styles.patchOn]}>
      <Icon name={icon} size={26} ink={active ? colour.text : colour.quiet} />
    </View>
    <Txt
      kind={active ? 'tabOn' : 'tab'}
      capped
      numberOfLines={1}
      maxFontSizeMultiplier={narrow ? 1 : 1.1}
      style={[styles.name, narrow && styles.narrow]}
    >
      {label}
    </Txt>
  </Press>
);

const styles = StyleSheet.create({
  bar: { backgroundColor: colour.page },
  panel: {
    backgroundColor: colour.card,
    borderTopLeftRadius: RADIUS,
    borderTopRightRadius: RADIUS,
    paddingTop: 10,
    boxShadow: '0 -6px 24px rgba(18, 19, 22, 0.07)',
  },
  tabs: {
    width: '100%',
    maxWidth: WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  // Each one takes a share of the spare room, so the gaps between them stay even.
  tab: { minHeight: 62, minWidth: 56, flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: 3 },
  name: { letterSpacing: -0.2 },
  narrow: { fontSize: type.tab.size, lineHeight: 22, letterSpacing: -0.4 },
  patch: { width: 54, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  patchOn: { backgroundColor: colour.accent },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: MARGIN - 8,
    marginBottom: 12,
    paddingVertical: 10,
    paddingLeft: 20,
    paddingRight: 10,
    borderRadius: RADIUS_SMALL + 14,
    backgroundColor: colour.main,
    maxWidth: WIDTH - 24,
    width: 'auto',
    alignSelf: 'stretch',
  },
  grow: { flex: 1 },
  small: { minHeight: 56, paddingVertical: 8, paddingHorizontal: 22 },
});
