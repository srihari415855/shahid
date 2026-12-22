import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const backendDir = fileURLToPath(new URL('../', import.meta.url));
const temporaryDir = mkdtempSync(join(tmpdir(), 'agrinex-tests-'));
const testDatabase = join(temporaryDir, 'test.db');
const env = { ...process.env, DATABASE_URL: `file:${testDatabase}`, NODE_ENV: 'test' };

try {
  const schema = spawnSync(
    process.execPath,
    [
      join(backendDir, 'node_modules', 'prisma', 'build', 'index.js'),
      'db',
      'execute',
      '--file',
      join(backendDir, 'prisma', 'test-schema.sql'),
      '--schema',
      join(backendDir, 'prisma', 'schema.prisma'),
    ],
    { cwd: backendDir, env, stdio: 'inherit' }
  );

  if (schema.error) throw schema.error;
  if (schema.status !== 0) throw new Error(`Test database initialization failed (${schema.status ?? 'unknown status'})`);

  const result = spawnSync(
    process.execPath,
    [join(backendDir, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--maxWorkers=1', '--minWorkers=1'],
    {
      cwd: backendDir,
      env,
      stdio: 'inherit',
    }
  );

  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(temporaryDir, { recursive: true, force: true });
}
