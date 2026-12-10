import Svg, { Circle, Path } from 'react-native-svg';

export type IconName =
  | 'compass'
  | 'chat'
  | 'user'
  | 'heart'
  | 'close'
  | 'back'
  | 'forward'
  | 'send'
  | 'more'
  | 'info'
  | 'shield'
  | 'pin'
  | 'check'
  | 'plus'
  | 'trash'
  | 'shuffle'
  | 'spark'
  | 'flag'
  | 'wheel'
  | 'sound'
  | 'mute'
  | 'people'
  | 'share'
  | 'image'
  | 'mic'
  | 'play'
  | 'pause'
  | 'calendar'
  | 'undo'
  | 'map'
  | 'bell'
  | 'music'
  | 'stop'
  | 'external'
  | 'search'
  | 'clock'
  | 'bolt'
  | 'ticket'
  | 'eyeOff'
  | 'minus';

const PATHS: Record<IconName, string> = {
  compass: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm3.5 5.5-2 5-5 2 2-5 5-2Z',
  chat: 'M4 5h16v11H9l-5 4V5Z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z',
  close: 'M6 6l12 12M18 6 6 18',
  back: 'M15 5l-7 7 7 7',
  forward: 'M9 5l7 7-7 7',
  send: 'M4 12 20 4l-6 16-3-7-7-1Z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 8v5m0-8h.01',
  shield: 'M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z',
  pin: 'M12 21s-6-5.3-6-11a6 6 0 0 1 12 0c0 5.7-6 11-6 11Zm0-9a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  check: 'M5 12.5 10 17 19 7',
  plus: 'M12 5v14M5 12h14',
  trash: 'M5 7h14M10 7V4h4v3m-7 0 1 13h8l1-13',
  shuffle: 'M4 7h3c4 0 6 10 10 10h3m-3-3 3 3-3 3M4 17h3c1.5 0 2.7-1.4 3.7-3M14 10c1-1.7 2-3 3-3h3m-3-3 3 3-3 3',
  spark: 'M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18',
  flag: 'M5 21V4m0 0h11l-2 4 2 4H5',
  wheel: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 0v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9',
  sound: 'M4 9h4l5-4v14l-5-4H4V9Zm13-1a5 5 0 0 1 0 8m2.5-10.5a8.5 8.5 0 0 1 0 13',
  mute: 'M4 9h4l5-4v14l-5-4H4V9Zm12 1 5 5m0-5-5 5',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9a6 6 0 0 1 12 0m1-9a3 3 0 1 0 0-6m2 15h3a5 5 0 0 0-4-5',
  share: 'M12 15V3m0 0L8 7m4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7',
  image: 'M4 5h16v14H4V5Zm0 10 4.5-4.5 4 4 2.5-2.5 5 5M15.5 9.5h.01',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-6 9a6 6 0 0 0 12 0m-6 6v3',
  play: 'M8 5.5v13l10-6.5-10-6.5Z',
  pause: 'M8 5v14m8-14v14',
  calendar: 'M5 6h14v14H5V6Zm0 4h14M9 3v5m6-5v5',
  undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  map: 'M9 4 4 6v14l5-2 6 2 5-2V4l-5 2-6-2Zm0 0v14m6-12v14',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4l2-2ZM10 20a2 2 0 0 0 4 0',
  music: 'M9 18V6l11-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  stop: 'M7 7h10v10H7V7Z',
  external: 'M14 4h6v6m0-6-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4-4',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l3 2',
  bolt: 'M13 3 5 14h6l-1 7 8-11h-6l1-7Z',
  ticket: 'M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4V7Zm10 0v10',
  minus: 'M5 12h14',
  eyeOff: 'M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A9.6 9.6 0 0 1 12 5c5 0 9 5 9 7a10 10 0 0 1-2.6 3.4M6.3 6.4C4.2 7.8 3 10 3 12c0 2 4 7 9 7 1.6 0 3-.4 4.3-1',
};

export function Icon({
  name,
  size = 24,
  color,
  strokeWidth = 2,
  filled = false,
}: {
  name: IconName;
  size?: number;
  color: string;
  strokeWidth?: number;
  filled?: boolean;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      <Path
        d={PATHS[name]}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill={filled ? color : 'none'}
      />
    </Svg>
  );
}

/** The UNDO symbol: an open loop with a Flare point. */
export function Symbol({ size = 40, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel="UNDO">
      <Path d="M87.59 36.32 A40 40 0 1 1 63.68 12.41" fill="none" stroke={color} strokeWidth={20} />
      <Circle cx={78.28} cy={21.72} r={10} fill="#FF5A3C" />
    </Svg>
  );
}

/** The UNDO wordmark. */
export function Wordmark({ height = 28, color }: { height?: number; color: string }) {
  const width = (height * 398) / 100;
  return (
    <Svg width={width} height={height} viewBox="0 0 398 100" accessibilityLabel="UNDO">
      <Path d="M10 0V60A30 30 0 0 0 70 60V0" fill="none" stroke={color} strokeWidth={20} />
      <Path d="M96 0h20v100H96z M156 0h20v100h-20z M96 0h24l56 100h-24z" fill={color} />
      <Path d="M202 0V100 M202 10H232A40 40 0 0 1 232 90H202" fill="none" stroke={color} strokeWidth={20} />
      <Path d="M385.59 36.32 A40 40 0 1 1 361.68 12.41" fill="none" stroke={color} strokeWidth={20} />
      <Circle cx={376.28} cy={21.72} r={10} fill="#FF5A3C" />
    </Svg>
  );
}
