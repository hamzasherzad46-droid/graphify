import type { Signed } from './signoff';

export type Device = 'iphone' | 'android' | 'tablet' | 'tv' | 'speaker';

export const DEVICES: readonly { id: Device; name: string; hint: string }[] = [
  { id: 'iphone', name: 'iPhone', hint: 'Has an Apple logo on the back' },
  { id: 'android', name: 'Android phone', hint: 'Samsung, Google and most others' },
  { id: 'tablet', name: 'Tablet', hint: 'An iPad or a Samsung tablet' },
  { id: 'tv', name: 'TV', hint: 'A smart TV or a streaming stick' },
  { id: 'speaker', name: 'Smart speaker', hint: 'Alexa or Google' },
];

export interface GuideStep {
  text: string;
  /** Shown when someone presses “Mine looks different”. */
  other: string;
}

export interface Guide extends Signed {
  id: string;
  device: Device;
  topic: string;
  title: string;
  minutes: number;
  steps: GuideStep[];
  /** The real device and software a person last followed these steps on. */
  checked: { software: string; date: string } | null;
  words: string[];
}

/**
 * Drafts. Each one must be followed on a real device before release: `checked` records that,
 * and release builds hide any guide where it is null.
 * No guide may ask for a password or suggest software that lets someone else control the device.
 */
export const GUIDES: readonly Guide[] = [
  {
    id: 'iphone-bigger-text',
    device: 'iphone',
    topic: 'Bigger text',
    title: 'Make your text bigger',
    minutes: 2,
    steps: [
      {
        text: 'Find Settings and tap it. The picture is a grey cog.',
        other: 'Can’t see it? Swipe down in the middle of the screen, type “Settings”, then tap the cog.',
      },
      {
        text: 'Scroll down and tap “Accessibility”.',
        other: 'It has a blue picture of a person in a circle, below “General”.',
      },
      {
        text: 'Tap “Display & Text Size”.',
        other: 'It’s near the top of the list, under the word “Vision”.',
      },
      {
        text: 'Tap “Larger Text”, then drag the slider at the bottom to the right.',
        other: 'The slider has a small A at one end and a big A at the other.',
      },
    ],
    checked: null,
    words: ['bigger', 'text', 'larger', 'letters', 'size', 'read', 'small', 'font'],
    signOff: null,
  },
  {
    id: 'iphone-video-call',
    device: 'iphone',
    topic: 'Video calls',
    title: 'Make a video call with FaceTime',
    minutes: 3,
    steps: [
      {
        text: 'Find FaceTime and tap it. The picture is a white video camera on green.',
        other: 'Can’t see it? Swipe down in the middle of the screen, type “FaceTime”, then tap it.',
      },
      {
        text: 'Tap the button to start a new FaceTime call.',
        other: 'It’s usually green, near the top. If you’ve called them before, tap their name instead.',
      },
      {
        text: 'Type the person’s name, then tap it when it appears.',
        other: 'If no name appears, they aren’t in your contacts yet. Type their phone number instead.',
      },
      {
        text: 'Tap the video button and hold the phone at eye level.',
        other: 'Look for a small video camera. A telephone picture makes a voice call.',
      },
      {
        text: 'To finish, tap the screen, then tap the red button.',
        other: 'It says “End” or shows a cross.',
      },
    ],
    checked: null,
    words: ['video', 'call', 'facetime', 'see', 'face'],
    signOff: null,
  },
  {
    id: 'iphone-wifi',
    device: 'iphone',
    topic: 'Wi-Fi',
    title: 'Join your Wi-Fi',
    minutes: 3,
    steps: [
      {
        text: 'Find Settings and tap it. The picture is a grey cog.',
        other: 'Can’t see it? Swipe down in the middle of the screen, type “Settings”, then tap the cog.',
      },
      {
        text: 'Tap “Wi-Fi”, near the top.',
        other: 'It has a white fan shape on blue.',
      },
      {
        text: 'Tap the name of your Wi-Fi. It’s printed on your router.',
        other: 'The router is the box from your internet company. Look for a sticker on the back or the bottom.',
      },
      {
        text: 'Type the Wi-Fi password from the same sticker, then tap “Join”. Capital letters matter.',
        other: 'If it says the password is wrong, check for a zero and a letter O, or a one and a letter L.',
      },
    ],
    checked: null,
    words: ['wifi', 'wi-fi', 'internet', 'connect', 'router', 'online'],
    signOff: null,
  },
  {
    id: 'iphone-share-photo',
    device: 'iphone',
    topic: 'Sharing photos',
    title: 'Send someone a photo',
    minutes: 2,
    steps: [
      {
        text: 'Find Photos and tap it. The picture is a flower of many colours.',
        other: 'Can’t see it? Swipe down in the middle of the screen, type “Photos”, then tap it.',
      },
      { text: 'Tap the photo you want to send.', other: 'Slide the photos up and down to find it.' },
      {
        text: 'Tap the share button. It’s a square with an arrow pointing up.',
        other: 'It’s in the bottom corner. If you can’t see it, tap the photo once.',
      },
      {
        text: 'Tap “Messages”, type the person’s name, then tap the arrow to send.',
        other: 'You can also tap WhatsApp or Mail, if you use those.',
      },
    ],
    checked: null,
    words: ['photo', 'photos', 'picture', 'pictures', 'send', 'share'],
    signOff: null,
  },
  {
    id: 'iphone-nhs-app',
    device: 'iphone',
    topic: 'The NHS App',
    title: 'Get the NHS App',
    minutes: 5,
    steps: [
      {
        text: 'Find the App Store and tap it. The picture is a white letter A on blue.',
        other: 'Can’t see it? Swipe down in the middle of the screen and type “App Store”.',
      },
      {
        text: 'Tap “Search”, then type “NHS App”.',
        other: '“Search” is at the bottom, next to a magnifying glass.',
      },
      {
        text: 'Look for the blue NHS logo and tap “Get”. It’s free.',
        other: 'If there’s a cloud with an arrow, you’ve had it before. Tap the cloud.',
      },
      {
        text: 'Open it and follow the steps to prove who you are. Have your passport or driving licence with you.',
        other: 'No passport or licence? Your GP surgery can help you set it up.',
      },
    ],
    checked: null,
    words: ['nhs', 'app', 'prescription', 'doctor', 'appointment'],
    signOff: null,
  },
  {
    id: 'iphone-banking',
    device: 'iphone',
    topic: 'Safer online banking',
    title: 'Bank more safely on your phone',
    minutes: 3,
    steps: [
      {
        text: 'Only get your bank’s app from the App Store. Never use a link in a text or email.',
        other: 'Not sure which app is the right one? Ask in your branch, or ring the number on your bank card.',
      },
      {
        text: 'Set your phone to lock, using your face, your finger or a passcode.',
        other: 'In Settings, look for “Face ID & Passcode” or “Touch ID & Passcode”.',
      },
      {
        text: 'Never read out a code your bank sends you, even to someone who says they’re from the bank.',
        other: 'Your bank will never ask for it. Anyone who does is a scammer.',
      },
      {
        text: 'If a call worries you, hang up and dial 159. It puts you through to your bank.',
        other: 'If 159 doesn’t work for your bank, ring the number on the back of your card.',
      },
    ],
    checked: null,
    words: ['bank', 'banking', 'money', 'safe', 'safely'],
    signOff: null,
  },
  {
    id: 'android-bigger-text',
    device: 'android',
    topic: 'Bigger text',
    title: 'Make your text bigger',
    minutes: 2,
    steps: [
      {
        text: 'Swipe down from the top of the screen, then tap the small cog.',
        other: 'You may need to swipe down twice. You can also look for “Settings” among your apps.',
      },
      {
        text: 'Tap “Display”.',
        other: 'On some phones it’s called “Display & touch” or “Display and brightness”.',
      },
      {
        text: 'Tap “Font size and style”, or “Display size and text”.',
        other: 'Can’t find it? Tap the magnifying glass at the top and type “font size”.',
      },
      {
        text: 'Drag the slider to the right until the words are easy to read.',
        other: 'Some phones have a plus button to press instead.',
      },
    ],
    checked: null,
    words: ['bigger', 'text', 'larger', 'letters', 'size', 'read', 'small', 'font'],
    signOff: null,
  },
  {
    id: 'android-video-call',
    device: 'android',
    topic: 'Video calls',
    title: 'Make a video call with WhatsApp',
    minutes: 3,
    steps: [
      {
        text: 'Find WhatsApp and tap it. The picture is a white telephone on green.',
        other: 'If you don’t have it, look for “WhatsApp Messenger” in the Play Store. It’s free.',
      },
      {
        text: 'Tap the name of the person you want to call.',
        other: 'Not in the list? Tap the green button at the bottom and choose them from your contacts.',
      },
      {
        text: 'Tap the video camera at the top of the screen.',
        other: 'The telephone next to it makes a voice call.',
      },
      {
        text: 'Hold the phone at eye level. To finish, tap the red button.',
        other: 'Can’t see the red button? Tap the screen once.',
      },
    ],
    checked: null,
    words: ['video', 'call', 'whatsapp', 'see', 'face'],
    signOff: null,
  },
  {
    id: 'android-wifi',
    device: 'android',
    topic: 'Wi-Fi',
    title: 'Join your Wi-Fi',
    minutes: 3,
    steps: [
      {
        text: 'Swipe down from the top of the screen. Press and hold the Wi-Fi button.',
        other: 'It’s a fan shape. On some phones it’s called “Internet”.',
      },
      {
        text: 'Tap the name of your Wi-Fi. It’s printed on your router.',
        other: 'The router is the box from your internet company. Look for a sticker on the back or the bottom.',
      },
      {
        text: 'Type the Wi-Fi password from the same sticker, then tap “Connect”. Capital letters matter.',
        other: 'If it doesn’t work, check for a zero and a letter O, or a one and a letter L.',
      },
    ],
    checked: null,
    words: ['wifi', 'wi-fi', 'internet', 'connect', 'router', 'online'],
    signOff: null,
  },
  {
    id: 'android-share-photo',
    device: 'android',
    topic: 'Sharing photos',
    title: 'Send someone a photo',
    minutes: 2,
    steps: [
      {
        text: 'Open your photos. Look for “Gallery” or “Photos”.',
        other: 'Can’t see it? Swipe up from the bottom of the screen and type “photos”.',
      },
      { text: 'Tap the photo you want to send.', other: 'Slide the photos up and down to find it.' },
      {
        text: 'Tap “Share”. It’s three dots joined by two lines.',
        other: 'If you can’t see it, tap the photo once.',
      },
      {
        text: 'Tap “Messages” or “WhatsApp”, choose the person, then tap the arrow to send.',
        other: 'You can also tap “Gmail” to send it by email.',
      },
    ],
    checked: null,
    words: ['photo', 'photos', 'picture', 'pictures', 'send', 'share'],
    signOff: null,
  },
  {
    id: 'android-nhs-app',
    device: 'android',
    topic: 'The NHS App',
    title: 'Get the NHS App',
    minutes: 5,
    steps: [
      {
        text: 'Find the Play Store and tap it. The picture is a coloured triangle.',
        other: 'Can’t see it? Swipe up from the bottom of the screen and type “Play Store”.',
      },
      { text: 'Tap “Search”, then type “NHS App”.', other: 'Look for a magnifying glass.' },
      {
        text: 'Look for the blue NHS logo and tap “Install”. It’s free.',
        other: 'If it says “Open”, you already have it.',
      },
      {
        text: 'Open it and follow the steps to prove who you are. Have your passport or driving licence with you.',
        other: 'No passport or licence? Your GP surgery can help you set it up.',
      },
    ],
    checked: null,
    words: ['nhs', 'app', 'prescription', 'doctor', 'appointment'],
    signOff: null,
  },
  {
    id: 'android-banking',
    device: 'android',
    topic: 'Safer online banking',
    title: 'Bank more safely on your phone',
    minutes: 3,
    steps: [
      {
        text: 'Only get your bank’s app from the Play Store. Never use a link in a text or email.',
        other: 'Not sure which app is the right one? Ask in your branch, or ring the number on your bank card.',
      },
      {
        text: 'Set your phone to lock, using your finger, your face or a PIN.',
        other: 'In Settings, look for “Lock screen” or “Security”.',
      },
      {
        text: 'Never read out a code your bank sends you, even to someone who says they’re from the bank.',
        other: 'Your bank will never ask for it. Anyone who does is a scammer.',
      },
      {
        text: 'If a call worries you, hang up and dial 159. It puts you through to your bank.',
        other: 'If 159 doesn’t work for your bank, ring the number on the back of your card.',
      },
    ],
    checked: null,
    words: ['bank', 'banking', 'money', 'safe', 'safely'],
    signOff: null,
  },
  {
    id: 'tablet-bigger-text',
    device: 'tablet',
    topic: 'Bigger text',
    title: 'Make your text bigger',
    minutes: 2,
    steps: [
      {
        text: 'Find Settings and tap it. The picture is a cog.',
        other: 'On a Samsung tablet, swipe down from the top and tap the small cog.',
      },
      {
        text: 'On an iPad, tap “Accessibility”. On other tablets, tap “Display”.',
        other: 'The list is down the left side. Slide it up to see more.',
      },
      {
        text: 'On an iPad, tap “Display & Text Size”, then “Larger Text”. On other tablets, tap “Font size”.',
        other: 'Can’t find it? Type “text size” in the search box at the top.',
      },
      {
        text: 'Drag the slider to the right until the words are easy to read.',
        other: 'The slider is at the bottom, between a small A and a big A.',
      },
    ],
    checked: null,
    words: ['bigger', 'text', 'larger', 'letters', 'size', 'read', 'small', 'font', 'ipad'],
    signOff: null,
  },
  {
    id: 'tv-subtitles',
    device: 'tv',
    topic: 'Subtitles',
    title: 'Turn on subtitles',
    minutes: 2,
    steps: [
      {
        text: 'Look for a button on your remote marked “Subtitle”, “SUB” or “CC”.',
        other: 'If there isn’t one, look for “Options”, “Tools” or “Settings”.',
      },
      {
        text: 'Press it once or twice, until words appear at the bottom of the picture.',
        other: 'Not every programme has them. Try BBC One.',
      },
      {
        text: 'On iPlayer or ITVX, press a button to show the controls, then choose the “S” or “Subtitles”.',
        other: 'Use the arrows on the remote to reach it, then press “OK”.',
      },
    ],
    checked: null,
    words: ['subtitles', 'words', 'hear', 'hearing', 'tv', 'television', 'telly'],
    signOff: null,
  },
  {
    id: 'speaker-first',
    device: 'speaker',
    topic: 'First things to ask',
    title: 'Talk to your smart speaker',
    minutes: 2,
    steps: [
      {
        text: 'Say the name first. For Amazon it’s “Alexa”. For Google it’s “Hey Google”.',
        other: 'Look for a light on the speaker. It comes on when it’s listening.',
      },
      {
        text: 'Then ask for something, such as “What’s the weather today?”',
        other: 'If it mishears, say the name again and ask in fewer words.',
      },
      {
        text: 'To make it stop, say its name, then “stop”.',
        other: 'You can also press the button on top.',
      },
      {
        text: 'Don’t ask it to buy things, and never tell it a PIN or a password.',
        other: 'Someone you trust can turn off buying in the speaker’s app.',
      },
    ],
    checked: null,
    words: ['alexa', 'speaker', 'google', 'echo'],
    signOff: null,
  },
];

export const guideById = (id: string): Guide | undefined => GUIDES.find((guide) => guide.id === id);
