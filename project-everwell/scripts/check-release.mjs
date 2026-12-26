/**
 * Lists everything still to do before this can go to the public, and fails if there is anything.
 *
 *   npm run check:release          the first release
 *   EXPO_PUBLIC_RELEASE=3 npm run check:release
 */
import { runnerImport } from 'vite';

const load = async (file) => (await runnerImport(file, { logLevel: 'error', envPrefix: 'EXPO_PUBLIC_' })).module;
const { isOn, PREVIEW, RELEASE, SUPABASE_KEY, SUPABASE_URL } = await load('./src/config.ts');
const { blockers } = await load('./src/rules/release.ts');

const found = blockers({ supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY, isOn });
if (PREVIEW) found.push({ who: 'Setup', what: 'EXPO_PUBLIC_MODE is “preview”, so drafts would be shown' });

const byWho = Map.groupBy(found, (blocker) => blocker.who);
for (const [who, list] of byWho) console.log(`\n${who} (${list.length})\n${list.map(({ what }) => `  - ${what}`).join('\n')}`);
console.log(found.length === 0 ? `Release ${RELEASE} is ready.` : `\nRelease ${RELEASE} isn’t ready: ${found.length} things to do.`);
process.exit(found.length === 0 ? 0 : 1);
