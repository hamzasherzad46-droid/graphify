import { createPool } from '../db';
import { loadDotEnv } from '../env';
import { migrate } from '../migrate';

loadDotEnv();
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}
const pool = createPool(url, 1);
migrate(pool)
  .then((ran) => {
    console.log(ran.length ? `Applied: ${ran.join(', ')}` : 'Database is up to date.');
  })
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
