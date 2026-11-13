import { config as loadDotenv } from 'dotenv';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/**
 * Load the workspace environment for server-only Next.js routes.
 *
 * Next resolves its automatic .env lookup from apps/admin. Local runtime
 * values live at the workspace root, so routes that do not import the shared
 * session module must load that file explicitly. Existing process/container
 * variables always win over values from the file.
 */
export function loadWorkspaceEnv(): void {
  let root = process.cwd();
  while (!existsSync(join(root, 'pnpm-workspace.yaml')) && dirname(root) !== root) {
    root = dirname(root);
  }
  loadDotenv({
    path: resolve(process.env.ENV_FILE || join(root, '.env')),
    override: false,
  });
}

loadWorkspaceEnv();
