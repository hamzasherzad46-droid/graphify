import { buildApp } from './app';
import { ConfigError, loadConfig } from './config';
import { createDeps } from './deps';
import { loadDotEnv } from './env';
import { migrate } from './migrate';
import { startDiscoveryRangeJob } from './discovery/range';
import { startMediaPurgeJob } from './media/purge';

async function main(): Promise<void> {
  loadDotEnv();
  let config;
  try {
    config = loadConfig(process.env);
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(err.message);
      process.exit(1);
    }
    throw err;
  }

  const deps = createDeps(config);
  if (config.env !== 'production') {
    const ran = await migrate(deps.pool);
    if (ran.length) console.log(`Applied migrations: ${ran.join(', ')}`);
  }
  const app = await buildApp(deps);
  const stopRangeJob = startDiscoveryRangeJob(deps.pool, config, app.log);
  const stopPurgeJob = startMediaPurgeJob(deps.pool, deps.storage, app.log);

  const shutdown = async (signal: string) => {
    app.log.info(`${signal} received, shutting down`);
    stopRangeJob();
    stopPurgeJob();
    await app.close();
    await deps.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  await app.listen({ host: config.host, port: config.port });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
