import { describe, expect, it } from 'vitest';
import { MOVES } from '../src/content/moves';
import { blockers } from '../src/rules/release';

const set = { supabaseUrl: 'https://example.com', supabaseKey: 'sb_publishable_x', isOn: () => true };
const about = (words: string, settings = set) => blockers(settings).filter(({ what }) => what.includes(words));

describe('the release check', () => {
  it('stops a release while any movement is unapproved', () => {
    expect(blockers(set).filter(({ what }) => /^Movement/.test(what))).toHaveLength(MOVES.length);
  });

  it('spots a secret key about to be put inside the app', () => {
    const old = `x.${btoa(JSON.stringify({ role: 'service_role' }))}.x`;
    for (const supabaseKey of ['sb_secret_abc', old]) expect(about('secret key', { ...set, supabaseKey })).toHaveLength(1);
    expect(about('secret key')).toHaveLength(0);
  });

  it('only asks about the features that are switched on', () => {
    expect(about('Lesson')).not.toHaveLength(0);
    expect(about('Lesson', { ...set, isOn: () => false })).toHaveLength(0);
  });
});
