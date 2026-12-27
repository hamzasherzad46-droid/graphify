import type { Clips } from './lines';

/** Made by scripts/make-voice.py. Each file is many short recordings, one after another. */
export const FILES: readonly number[] = [
  require('../../assets/voice/voice-00.mp3'),
  require('../../assets/voice/voice-01.mp3'),
  require('../../assets/voice/voice-02.mp3'),
  require('../../assets/voice/voice-03.mp3'),
  require('../../assets/voice/voice-04.mp3'),
  require('../../assets/voice/voice-05.mp3'),
  require('../../assets/voice/voice-06.mp3'),
  require('../../assets/voice/voice-07.mp3'),
  require('../../assets/voice/voice-08.mp3'),
  require('../../assets/voice/voice-09.mp3'),
  require('../../assets/voice/voice-10.mp3'),
  require('../../assets/voice/voice-11.mp3'),
  require('../../assets/voice/voice-12.mp3'),
  require('../../assets/voice/voice-13.mp3'),
  require('../../assets/voice/voice-14.mp3'),
  require('../../assets/voice/voice-15.mp3'),
  require('../../assets/voice/voice-16.mp3'),
  require('../../assets/voice/voice-17.mp3'),
  require('../../assets/voice/voice-18.mp3'),
  require('../../assets/voice/voice-19.mp3'),
  require('../../assets/voice/voice-20.mp3'),
  require('../../assets/voice/voice-21.mp3'),
  require('../../assets/voice/voice-22.mp3'),
  require('../../assets/voice/voice-23.mp3'),
  require('../../assets/voice/voice-24.mp3'),
  require('../../assets/voice/voice-25.mp3'),
  require('../../assets/voice/voice-26.mp3'),
  require('../../assets/voice/voice-27.mp3'),
  require('../../assets/voice/voice-28.mp3'),
];

/** Where each line sits in them. */
export const clips: Clips = require('../../assets/voice/lines.json');
