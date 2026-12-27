import type { Clips } from './lines';

/** Made by scripts/make-voice.py. Each file is many short recordings, one after another. */
export const FILES: readonly number[] = [];

/** Where each line sits in them. */
export const clips: Clips = require('../../assets/voice/lines.json');
