import { mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const dataDir = resolve(process.env.DATA_DIR || resolve(root, 'data'));
mkdirSync(dataDir, { recursive: true });
const env = {
  ...process.env,
  DATABASE_URL: process.env.DATABASE_URL || `file:${resolve(dataDir, 'agroverse.db')}`,
};

const prisma = spawn(process.execPath, [
  resolve(root, 'backend/node_modules/prisma/build/index.js'),
  'db', 'push', '--schema', resolve(root, 'backend/prisma/schema.prisma'),
], { cwd: root, env, stdio: 'inherit' });

prisma.on('error', (error) => { console.error(error); process.exitCode = 1; });
prisma.on('exit', (code) => {
  if (code !== 0) { process.exitCode = code || 1; return; }
  const server = spawn(process.execPath, [resolve(root, 'backend/dist/server.js')], { cwd: root, env, stdio: 'inherit' });
  server.on('error', (error) => { console.error(error); process.exitCode = 1; });
  server.on('exit', (serverCode) => { process.exitCode = serverCode || 0; });
});
