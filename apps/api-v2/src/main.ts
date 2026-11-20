import { createApiV2 } from './bootstrap.js';

async function main() {
  const runtime = await createApiV2();
  runtime.app.enableShutdownHooks(['SIGINT', 'SIGTERM']);
  try {
    await runtime.app.listen(runtime.config.API_V2_PORT, runtime.config.API_V2_HOST);
    runtime.logger.info({ event: 'api_v2.started', port: runtime.config.API_V2_PORT });
  } catch {
    await runtime.app.close();
    throw new Error('API_V2_STARTUP_FAILED');
  }
}

main().catch(() => {
  // Never print config values, driver diagnostics, stack traces or upstream messages.
  process.stderr.write(
    '{"service":"api-v2","event":"startup.failed","code":"API_V2_STARTUP_FAILED"}\n',
  );
  process.exitCode = 1;
});
