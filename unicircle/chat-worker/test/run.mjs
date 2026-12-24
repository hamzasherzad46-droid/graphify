// Runs every server test against its own fresh local copy of the server (wrangler dev), so rate
// limits and accounts from one suite never leak into the next. Usage: npm test [suite ...]
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const OWNER = ['OWNER_EMAILS:owner@gmail.com'];
const DIAG = 'test-diagnostic-key-0123456789abcdefghijkl';
const SUITES = [
  { name: 'safety', file: 'safety.test.mjs', vars: ['DEV_CODES:1', ...OWNER, 'REVIEW_EMAIL:review@example.com', 'REVIEW_CODE:246810'] },
  { name: 'admin', file: 'admin.test.mjs', vars: ['DEV_CODES:1', ...OWNER] },
  { name: 'owner', file: 'owner.test.mjs', vars: ['DEV_CODES:1', ...OWNER] },
  { name: 'verify', file: 'verify.test.mjs', vars: ['DEV_CODES:1'], env: { PHASE: 'codes' } },
  { name: 'verify-off', file: 'verify.test.mjs', vars: [], env: { PHASE: 'nocodes' } },
  { name: 'account', file: 'account.test.mjs', vars: ['DEV_CODES:1', ...OWNER] },
  { name: 'ai', file: 'ai.test.mjs', vars: ['DEV_CODES:1', ...OWNER, `DIAG_KEY:${DIAG}`], env: { DIAG } },
  { name: 'sync', file: 'sync.test.mjs', vars: ['DEV_CODES:1'] },
  { name: 'groups', file: 'groups.test.mjs', vars: ['DEV_CODES:1', ...OWNER] },
  // A stand-in push service on this computer (port 12113) takes the place of Apple's, Google's and Expo's.
  { name: 'push', file: 'push.test.mjs', vars: ['DEV_CODES:1', 'PUSH_TEST_ORIGINS:http://localhost:12113', 'EXPO_PUSH_URL:http://localhost:12113/expo'], env: { PUSH_PORT: '12113' } },
  // A stand-in university timetable server on this computer (port 12115).
  { name: 'calendar', file: 'calendar.test.mjs', vars: ['CALENDAR_TEST_ORIGINS:http://localhost:12115'], env: { CAL_PORT: '12115' } },
  // Two years, a year and 90 days become a few seconds.
  { name: 'retention', file: 'retention.test.mjs', vars: ['DEV_CODES:1', ...OWNER, 'INACTIVE_DAYS:0.00005', 'REPORT_DAYS:0.00005', 'ERROR_DAYS:0.00005', 'PURGE_EVERY_MS:500'] },
  {
    name: 'billing',
    file: 'billing.test.mjs',
    vars: ['DEV_CODES:1', ...OWNER, 'STRIPE_SECRET_KEY:sk_test_mock', 'STRIPE_WEBHOOK_SECRET:whsec_test_mock', 'STRIPE_API_BASE:http://localhost:12111'],
    env: { WEBHOOK_SECRET: 'whsec_test_mock', STRIPE_MOCK_PORT: '12111' },
  },
  { name: 'billing-off', file: 'billing-off.test.mjs', vars: ['DEV_CODES:1', 'STRIPE_SECRET_KEY:sk_live_not_a_real_key'], env: { PHASE: 'live' } },
  { name: 'billing-nokey', file: 'billing-off.test.mjs', vars: ['DEV_CODES:1', 'STRIPE_WEBHOOK_SECRET:whsec_only'], env: { PHASE: 'nokey' } },
];

const only = process.argv.slice(2);

// Workers AI only runs on Cloudflare, so tests use a copy of the settings without it and a stand-in
// AI (AI_PROVIDER=fake) that gives well-formed made-up answers. Real AI is checked after deploying.
const config = join(root, `.wrangler-test-${process.pid}.toml`);
writeFileSync(config, readFileSync(join(root, 'wrangler.toml'), 'utf8').replace(/\n\[ai\]\nbinding = "AI"\n/, '\n'));
const common = ['--config', config, '--var', 'AI_PROVIDER:fake'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(url, ms = 60_000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      if ((await fetch(url)).ok) return true;
    } catch {}
    await sleep(500);
  }
  return false;
}

function run(cmd, args, opts) {
  return new Promise((res) => {
    const p = spawn(cmd, args, { stdio: 'inherit', ...opts });
    p.on('exit', (code) => res(code ?? 1));
  });
}

let failed = 0;
// To run several at once, give each its own ports: PORT_BASE=8820 npm test push
let port = Number(process.env.PORT_BASE) || 8790;
for (const s of SUITES) {
  if (only.length && !only.includes(s.name)) continue;
  port += 1;
  const dir = mkdtempSync(join(tmpdir(), `uc-${s.name}-`));
  const args = ['wrangler', 'dev', '--port', String(port), '--inspector-port', String(port + 1000), '--persist-to', dir, ...common, ...s.vars.flatMap((v) => ['--var', v])];
  const server = spawn('npx', args, { cwd: root, detached: true, stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
  console.log(`\n== ${s.name} (port ${port})`);
  try {
    if (!(await waitFor(`http://localhost:${port}/health`))) {
      console.log(`FAIL  the server didn't start for ${s.name}`);
      failed++;
      continue;
    }
    const code = await run(process.execPath, [join(here, s.file)], { env: { ...process.env, BASE: `http://localhost:${port}`, ...(s.env || {}) } });
    if (code !== 0) failed++;
  } finally {
    try {
      process.kill(-server.pid, 'SIGTERM');
    } catch {}
    await sleep(800);
    rmSync(dir, { recursive: true, force: true });
  }
}
rmSync(config, { force: true });
console.log(failed ? `\n${failed} suite(s) failed` : '\nAll suites passed');
process.exit(failed ? 1 : 0);
