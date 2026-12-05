import { createPool } from '../db';
import { loadDotEnv } from '../env';
import { audit } from '../audit';
import { resetStaffTwoStep } from '../staff/two-step';

// Usage: npm run staff:reset-two-step -w @undo/api -- person@example.com
// For a staff member who lost both their authenticator and their recovery codes when no other
// admin can reset it in the console. They set two-step sign-in up again at their next sign-in.
loadDotEnv();
const [email] = process.argv.slice(2);
if (!email) {
  console.error('Usage: staff:reset-two-step <email>');
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}
const pool = createPool(url, 1);
try {
  const { rows } = await pool.query<{ id: string }>(
    `select u.id from users u join staff_members s on s.user_id = u.id where u.email = $1`,
    [email.trim().toLowerCase()],
  );
  const user = rows[0];
  if (!user) throw new Error(`No staff account with email ${email}.`);
  await resetStaffTwoStep(pool, user.id);
  await audit(pool, { actorKind: 'system', actorId: null, action: 'staff.two_step_reset', targetKind: 'user', targetId: user.id });
  console.log(`Two-step sign-in reset for ${email}. They will set it up again when they next open staff tools.`);
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
