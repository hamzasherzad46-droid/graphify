import { createPool } from '../db';
import { loadDotEnv } from '../env';
import { audit } from '../audit';

// Usage: npm run staff:create -w @undo/api -- person@example.com moderator|admin
// Promotes an existing, email-verified account. Staff accounts are never created by the API.
loadDotEnv();
const [email, role = 'moderator'] = process.argv.slice(2);
if (!email || !['moderator', 'admin'].includes(role)) {
  console.error('Usage: staff:create <email> [moderator|admin]');
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}
const pool = createPool(url, 1);
try {
  const { rows } = await pool.query<{ id: string; email_verified_at: Date | null }>(
    `select id, email_verified_at from users where email = $1`,
    [email],
  );
  const user = rows[0];
  if (!user) throw new Error(`No account with email ${email}. Register in the app first.`);
  if (!user.email_verified_at) throw new Error('Verify the account email before granting staff access.');
  await pool.query(
    `insert into staff_members (user_id, role) values ($1, $2) on conflict (user_id) do update set role = excluded.role`,
    [user.id, role],
  );
  await audit(pool, { actorKind: 'system', actorId: null, action: 'staff.granted', targetKind: 'user', targetId: user.id, metadata: { role } });
  console.log(`${email} is now ${role}.`);
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
