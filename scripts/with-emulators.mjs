import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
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
  if (cmd === 'npx') {
    const binName = args[0];
    if (binName === 'vitest') {
      const vitestEntry = path.resolve(process.cwd(), 'node_modules', 'vitest', 'vitest.mjs');
      if (fs.existsSync(vitestEntry)) {
        return { bin: process.execPath, fullArgs: [vitestEntry, ...args.slice(1)], shell: false };
      }
    }
    if (binName === 'playwright') {
      const pwEntry = path.resolve(process.cwd(), 'node_modules', '@playwright', 'test', 'cli.js');
      if (fs.existsSync(pwEntry)) {
        return { bin: process.execPath, fullArgs: [pwEntry, ...args.slice(1)], shell: false };
      }
    }
    if (binName === 'tsx') {
      const tsxEntry = path.resolve(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
      if (fs.existsSync(tsxEntry)) {
        return { bin: process.execPath, fullArgs: [tsxEntry, ...args.slice(1)], shell: false };
      }
    }
    if (binName === 'next') {
      const nextEntry = path.resolve(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
      if (fs.existsSync(nextEntry)) {
        return { bin: process.execPath, fullArgs: [nextEntry, ...args.slice(1)], shell: false };
      }
    }
  }
  return { bin: cmd, fullArgs: args, shell: process.platform === 'win32' };
}

function canConnectTcp(host, port, timeoutMs = 400) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (ok) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function runSubCommand(cmd, args, env) {
  const resolved = resolveCommand(cmd, args);
  const child = spawn(resolved.bin, resolved.fullArgs, {
    env,
    stdio: 'inherit',
    shell: resolved.shell,
  });
  return new Promise((resolve) => {
    child.on('exit', (code) => resolve(code ?? 1));
    child.on('error', (err) => {
      console.error(err);
      resolve(1);
    });
  });
}

async function main() {
  const args = process.argv.slice(2);
  const sepIndex = args.indexOf('--');
  if (sepIndex === -1 || sepIndex === args.length - 1) {
    console.error(
      'Usage: node scripts/with-emulators.mjs [--only auth,firestore,storage] [--project id] [--seed] -- <command> [...args]',
    );
    process.exit(2);
  }

  let only = 'firestore,storage';
  let project = 'demo-shelfmark';
  let shouldSeed = false;
  let shouldRebuild = false;

  const preArgs = args.slice(0, sepIndex);
  for (let i = 0; i < preArgs.length; i += 1) {
    if (preArgs[i] === '--only' && preArgs[i + 1]) {
      only = preArgs[i + 1];
      i += 1;
    } else if (preArgs[i] === '--project' && preArgs[i + 1]) {
      project = preArgs[i + 1];
      i += 1;
    } else if (preArgs[i] === '--seed') {
      shouldSeed = true;
    } else if (preArgs[i] === '--rebuild') {
      shouldRebuild = true;
    }
  }

  const requiredEmulators = only
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const cmdParts = args.slice(sepIndex + 1);
  const env = buildEnv({
    ...(shouldSeed ? { NEXT_DIST_DIR: '.next-e2e' } : {}),
    FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
    FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9199',
    FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
    FIREBASE_PROJECT_ID: project,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: project,
    FIREBASE_STORAGE_BUCKET: `${project}.firebasestorage.app`,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: `${project}.firebasestorage.app`,
    NEXT_PUBLIC_USE_EMULATORS: 'true',
  });

  const firebaseEntry = path.resolve(
    process.cwd(),
    'node_modules',
    'firebase-tools',
    'lib',
    'bin',
    'firebase.js',
  );

  const hubLocator = path.join(os.tmpdir(), `hub-${project}.json`);
  try {
    if (fs.existsSync(hubLocator)) fs.unlinkSync(hubLocator);
  } catch {
    // ignore
  }

  const emu = spawn(
    process.execPath,
    [firebaseEntry, 'emulators:start', '--project', project, '--only', only],
    {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
      detached: process.platform !== 'win32',
    },
  );

  emu.stdout.on('data', (chunk) => process.stdout.write(chunk));
  emu.stderr.on('data', (chunk) => process.stderr.write(chunk));

  let emuExitedError = null;
  emu.on('exit', (code) => {
    emuExitedError = new Error(`Firebase emulator exited early with code ${code ?? 1}`);
  });

  let exitCode = 1;
  try {
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline) {
      if (emuExitedError) throw emuExitedError;
      try {
        const res = await fetch('http://127.0.0.1:4400/emulators');
        if (res.ok) {
          const data = await res.json();
          const hubReady = requiredEmulators.every((name) => Boolean(data[name]));
          if (hubReady) {
            const portsReady = await Promise.all(
              requiredEmulators.map((name) => {
                const info = data[name];
                return canConnectTcp(info.host || '127.0.0.1', Number(info.port));
              }),
            );
            if (portsReady.every(Boolean)) break;
          }
        }
      } catch {
        // Emulator hub still starting
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    if (emuExitedError) throw emuExitedError;
    if (shouldSeed) {
      const distDir = env.NEXT_DIST_DIR || '.next';
      const manifestPath = path.resolve(process.cwd(), distDir, 'routes-manifest.json');
      let hasValidBuild = false;
      try {
        if (fs.existsSync(manifestPath)) {
          const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
          hasValidBuild = Array.isArray(parsed.dataRoutes);
        }
      } catch {
        hasValidBuild = false;
      }
      if (shouldRebuild || !hasValidBuild) {
        const buildCode = await runSubCommand('npx', ['next', 'build'], env);
        if (buildCode !== 0) {
          throw new Error(`Next.js build failed with exit code ${buildCode}`);
        }
      }
      const seedCode = await runSubCommand('npx', ['tsx', 'scripts/seed-emulator.ts'], env);
      if (seedCode !== 0) {
        throw new Error(`Emulator seed failed with exit code ${seedCode}`);
      }
    }
    exitCode = await runSubCommand(cmdParts[0], cmdParts.slice(1), env);
  } finally {
    killTree(emu.pid);
    try {
      if (fs.existsSync(hubLocator)) fs.unlinkSync(hubLocator);
    } catch {
      // ignore
    }
  }
  process.exit(exitCode);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
