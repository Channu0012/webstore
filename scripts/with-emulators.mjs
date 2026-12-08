import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function resolveJavaBinDir() {
  const adoptiumBase = 'C:\\Program Files\\Eclipse Adoptium';
  if (fs.existsSync(adoptiumBase)) {
    const dirs = fs.readdirSync(adoptiumBase).sort().reverse();
    for (const dir of dirs) {
      const bin = path.join(adoptiumBase, dir, 'bin');
      if (fs.existsSync(path.join(bin, 'java.exe'))) {
        return bin;
      }
    }
  }
  return null;
}

function buildEnv(extraEnv = {}) {
  const env = { ...process.env, ...extraEnv };
  const javaBin = resolveJavaBinDir();
  if (javaBin && !(env.PATH || '').includes(javaBin)) {
    env.PATH = `${javaBin}${path.delimiter}${env.PATH || ''}`;
  }
  return env;
}

async function waitForHub(hubPort = 4400, required = ['firestore', 'storage'], timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${hubPort}/emulators`);
      if (res.ok) {
        const data = await res.json();
        const ready = required.every((name) => Boolean(data[name]));
        if (ready) return;
      }
    } catch {
      // Emulator hub still starting
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for Firebase emulators (${required.join(', ')})`);
}

function killTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        // already exited
      }
    }
  }
}

function resolveCommand(cmd, args) {
  if (cmd === 'npx' || cmd === 'npm') {
    if (cmd === 'npx' && args[0] === 'vitest') {
      const vitestEntry = path.resolve(process.cwd(), 'node_modules', 'vitest', 'vitest.mjs');
      if (fs.existsSync(vitestEntry)) {
        return { bin: process.execPath, fullArgs: [vitestEntry, ...args.slice(1)], shell: false };
      }
    }
    const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', `${cmd}-cli.js`);
    if (fs.existsSync(npmCli)) {
      return { bin: process.execPath, fullArgs: [npmCli, ...args], shell: false };
    }
  }
  return { bin: cmd, fullArgs: args, shell: process.platform === 'win32' };
}

async function main() {
  const args = process.argv.slice(2);
  const sepIndex = args.indexOf('--');
  if (sepIndex === -1 || sepIndex === args.length - 1) {
    console.error('Usage: node scripts/with-emulators.mjs [--only firestore,storage] -- <command> [...args]');
    process.exit(2);
  }

  let only = 'firestore,storage';
  const preArgs = args.slice(0, sepIndex);
  const onlyIdx = preArgs.indexOf('--only');
  if (onlyIdx !== -1 && preArgs[onlyIdx + 1]) {
    only = preArgs[onlyIdx + 1];
  }
  const requiredEmulators = only.split(',').map((s) => s.trim()).filter(Boolean);
  const cmdParts = args.slice(sepIndex + 1);
  const env = buildEnv({
    FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
    FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9199',
    FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  });

  const firebaseEntry = path.resolve(
    process.cwd(),
    'node_modules',
    'firebase-tools',
    'lib',
    'bin',
    'firebase.js',
  );

  const emu = spawn(process.execPath, [firebaseEntry, 'emulators:start', '--project', 'demo-shelfmark', '--only', only], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
    detached: process.platform !== 'win32',
  });

  emu.stdout.on('data', (chunk) => process.stdout.write(chunk));
  emu.stderr.on('data', (chunk) => process.stderr.write(chunk));

  let exitCode = 1;
  try {
    await waitForHub(4400, requiredEmulators);
    const resolved = resolveCommand(cmdParts[0], cmdParts.slice(1));
    const child = spawn(resolved.bin, resolved.fullArgs, {
      env,
      stdio: 'inherit',
      shell: resolved.shell,
    });
    exitCode = await new Promise((resolve) => {
      child.on('exit', (code) => resolve(code ?? 1));
      child.on('error', (err) => {
        console.error(err);
        resolve(1);
      });
    });
  } finally {
    killTree(emu.pid);
  }
  process.exit(exitCode);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
