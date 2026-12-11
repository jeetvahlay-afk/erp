
const { spawn, exec } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');

const rootDir = path.resolve(__dirname, '..');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

function readEnvFilePort(dir, keys) {
  try {
    const envPath = path.resolve(rootDir, dir, '.env');
    if (!fs.existsSync(envPath)) return null;
    const content = fs.readFileSync(envPath, 'utf8');
    for (const key of keys) {
      const match = content.match(new RegExp(`^\\s*${key}\\s*=\\s*["']?(\\d+)["']?`, 'm'));
      if (match) {
        const parsed = Number(match[1]);
        if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) return parsed;
      }
    }
  } catch {
    // ignore env parse errors
  }
  return null;
}

function readEnvPort(dir, keys, fallback, { allowGenericProcessPort = false } = {}) {
  for (const key of keys) {
    if (key === 'PORT' && !allowGenericProcessPort) continue;
    const fromProc = Number(process.env[key]);
    if (Number.isInteger(fromProc) && fromProc > 0 && fromProc <= 65535) return fromProc;
  }
  const fromFile = readEnvFilePort(dir, keys);
  if (fromFile) return fromFile;
  return fallback;
}

function probeHostPort(port, host, timeout = 400) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(timeout);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

async function checkPort(port, timeout = 400) {
  const [v4, v6] = await Promise.all([
    probeHostPort(port, '127.0.0.1', timeout),
    probeHostPort(port, '::1', timeout),
  ]);
  return v4 || v6;
}

async function waitForPort(port, { timeoutMs = 15000, intervalMs = 200, child = null } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child && child.exitCode !== null) return false;
    if (await checkPort(port, 300)) return true;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  return false;
}

function killTree(pid) {
  if (!pid) return;
  try {
    if (isWin) {
      exec(`taskkill /pid ${pid} /T /F`, () => { });
    } else {
      process.kill(-pid, 'SIGTERM');
    }
  } catch {
    // Process already gone
  }
}

const processes = [];

function startService({ name, dir, color, script = 'dev', extraEnv = {} }) {
  const fullDir = path.resolve(rootDir, dir);
  const child = spawn(npmCmd, ['run', script], {
    cwd: fullDir,
    env: { ...process.env, ...extraEnv },
    stdio: ['inherit', 'pipe', 'pipe'],
    shell: isWin,
    detached: !isWin,
  });

  processes.push({ name, child, dir });

  const paddedName = name.padEnd(8, ' ');
  const formatLog = (data, isError = false) => {
    const lines = data.toString().split(/\r?\n/).filter(Boolean);
    for (const line of lines) {
      const prefix = `${color}[${paddedName}]\x1b[0m`;
      if (isError) {
        process.stderr.write(`${prefix} ${line}\n`);
      } else {
        process.stdout.write(`${prefix} ${line}\n`);
      }
    }
  };

  child.stdout.on('data', (d) => formatLog(d, false));
  child.stderr.on('data', (d) => formatLog(d, true));

  child.on('error', (err) => {
    console.error(`\x1b[31m[${name}] Failed to start:\x1b[0m`, err.message);
  });

  child.on('close', (code) => {
    if (code !== 0 && code !== null) {
      console.log(`\x1b[33m[${name}] Process exited with code ${code}\x1b[0m`);
    }
  });

  return child;
}

async function main() {
  const clientIndex = path.resolve(rootDir, 'client/dist/index.html');
  const isProdWithBuild = process.env.NODE_ENV === 'production' && fs.existsSync(clientIndex);

  if (isProdWithBuild) {
    console.log('\x1b[36m' + '='.repeat(62));
    console.log('   TeamHub ERP - Single-Server Production Runtime');
    console.log('='.repeat(62) + '\x1b[0m');
    const serverChild = spawn(npmCmd, ['run', 'start'], {
      cwd: path.resolve(rootDir, 'server'),
      env: { ...process.env },
      stdio: 'inherit',
      shell: isWin,
      detached: !isWin,
    });
    processes.push({ name: 'Backend', child: serverChild, dir: 'server' });
    const shutdownProd = () => {
      for (const { child } of processes) {
        if (child && child.pid) killTree(child.pid);
      }
      setTimeout(() => process.exit(0), 500);
    };
    process.on('SIGINT', shutdownProd);
    process.on('SIGTERM', shutdownProd);
    serverChild.on('close', (code) => {
      process.exit(code ?? 0);
    });
    return;
  }

  console.log('\x1b[36m' + '='.repeat(62));
  console.log('   TeamHub ERP & Assessment Portal - Unified Environment');
  console.log('='.repeat(62) + '\x1b[0m');

  // On single-server hosting, generic PORT (e.g. 8080) belongs to the main web Frontend.
  // Backend & Assessment keep their internal non-colliding ports (default 5000 & 5174).
  const clientPort = readEnvPort('client', ['CLIENT_PORT', 'VITE_PORT', 'PORT'], 5173, { allowGenericProcessPort: true });
  let serverPort = readEnvPort('server', ['SERVER_PORT', 'BACKEND_PORT', 'PORT'], 5000, { allowGenericProcessPort: false });
  if (serverPort === clientPort) {
    serverPort = clientPort === 5000 ? 5001 : 5000;
  }
  let assessmentPort = readEnvPort('assessment-client', ['ASSESSMENT_PORT', 'PORT'], 5174, { allowGenericProcessPort: false });
  while (assessmentPort === clientPort || assessmentPort === serverPort) {
    assessmentPort += 1;
  }

  const [serverActive, clientActive, assessmentActive] = await Promise.all([
    checkPort(serverPort),
    checkPort(clientPort),
    checkPort(assessmentPort),
  ]);

  const isProd = process.env.NODE_ENV === 'production';
  const apiProxyTarget = `http://127.0.0.1:${serverPort}`;

  console.log('Checking service ports...');
  if (serverActive) console.log(`  \x1b[33m- Port ${serverPort} (Backend API) is already active.\x1b[0m`);
  if (clientActive) console.log(`  \x1b[33m- Port ${clientPort} (ERP Client) is already active.\x1b[0m`);
  if (assessmentActive) console.log(`  \x1b[33m- Port ${assessmentPort} (Assessment Portal) is already active.\x1b[0m`);

  if (!serverActive) {
    console.log('  \x1b[32m✔ Starting Backend API (server)...\x1b[0m');
    const backendChild = startService({
      name: 'Backend',
      dir: 'server',
      color: '\x1b[35m',
      script: isProd ? 'start' : 'dev',
      extraEnv: { PORT: String(serverPort) },
    });
    const ready = await waitForPort(serverPort, { child: backendChild });
    if (!ready) {
      console.log(`  \x1b[33m! Backend port ${serverPort} did not open in time; starting frontends anyway.\x1b[0m`);
    }
  }

  if (!clientActive) {
    console.log('  \x1b[32m✔ Starting ERP Web Client (client)...\x1b[0m');
    startService({
      name: 'Frontend',
      dir: 'client',
      color: '\x1b[32m',
      script: 'dev',
      extraEnv: {
        DISABLE_AUTO_ASSESSMENT: '1',
        PORT: String(clientPort),
        VITE_PORT: String(clientPort),
        VITE_ASSESSMENT_PORT: String(assessmentPort),
        VITE_DEV_API_PROXY: apiProxyTarget,
        VITE_ALLOWED_HOSTS: process.env.VITE_ALLOWED_HOSTS || '*',
      },
    });
  }

  if (!assessmentActive) {
    console.log('  \x1b[32m✔ Starting Assessment Portal (assessment-client)...\x1b[0m');
    startService({
      name: 'Assessment',
      dir: 'assessment-client',
      color: '\x1b[36m',
      script: 'dev',
      extraEnv: {
        PORT: String(assessmentPort),
        VITE_PORT: String(assessmentPort),
        VITE_DEV_API_PROXY: apiProxyTarget,
        VITE_ALLOWED_HOSTS: process.env.VITE_ALLOWED_HOSTS || '*',
      },
    });
  }

  console.log('\n\x1b[32mReady! Services accessible at:\x1b[0m');
  console.log(`  • \x1b[1mERP Client:\x1b[0m         \x1b[34mhttp://localhost:${clientPort}\x1b[0m`);
  console.log(`  • \x1b[1mAssessment Portal:\x1b[0m  \x1b[34mhttp://localhost:${assessmentPort}\x1b[0m`);
  console.log(`  • \x1b[1mBackend API:\x1b[0m        \x1b[34mhttp://localhost:${serverPort}\x1b[0m`);
  console.log('\nPress \x1b[1mCtrl+C\x1b[0m to stop all services cleanly.\n');

  const shutdown = () => {
    console.log('\n\x1b[33mStopping all services cleanly...\x1b[0m');
    for (const { child } of processes) {
      if (child && child.pid) {
        killTree(child.pid);
      }
    }
    setTimeout(() => process.exit(0), 1000);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.on('exit', shutdown);
}

main().catch((err) => {
  console.error('Startup error:', err);
  process.exit(1);
});
