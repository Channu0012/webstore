import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const targetDir = process.argv[2] || 'tests/unit';
const absDir = path.resolve(process.cwd(), targetDir);
const files = fs
  .readdirSync(absDir)
  .filter((f) => f.endsWith('.test.ts'))
  .map((f) => path.join(targetDir, f));

if (files.length === 0) {
  console.error(`No *.test.ts files found in ${targetDir}`);
  process.exit(1);
}

const tsxCli = path.resolve(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
const res = spawnSync(process.execPath, [tsxCli, '--test', ...files], {
  stdio: 'inherit',
  env: process.env,
});
process.exit(res.status ?? 1);
