import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { spawn, exec } from 'node:child_process';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

async function isPortActive(port, timeout = 400) {
  const [v4, v6] = await Promise.all([
    probeHostPort(port, '127.0.0.1', timeout),
    probeHostPort(port, '::1', timeout),
  ]);
  return v4 || v6;
}

function autoStartAssessmentPlugin() {
  let assessmentProcess = null;

  const killAssessment = () => {
    if (!assessmentProcess || assessmentProcess.killed) return;
    try {
      if (process.platform === 'win32') {
        exec(`taskkill /pid ${assessmentProcess.pid} /T /F`, () => {});
      } else {
        process.kill(-assessmentProcess.pid, 'SIGTERM');
      }
    } catch {
      // process already exited
    }
    assessmentProcess = null;
  };

  return {
    name: 'auto-start-assessment-portal',
    apply: 'serve',
    async configureServer(server) {
      if (process.env.DISABLE_AUTO_ASSESSMENT === '1') {
        return;
      }
      const assessmentDir = path.resolve(__dirname, '../assessment-client');
      const inUse = await isPortActive(5174);
      if (inUse) {
        server.config.logger.info('\x1b[36m[Assessment Portal]\x1b[0m Port 5174 active — portal already running.');
        return;
      }

      server.config.logger.info('\x1b[36m[Assessment Portal]\x1b[0m Automatically launching assessment portal at http://localhost:5174 ...');
      const isWin = process.platform === 'win32';
      assessmentProcess = spawn(isWin ? 'npm.cmd' : 'npm', ['run', 'dev'], {
        cwd: assessmentDir,
        stdio: 'inherit',
        shell: isWin,
        detached: !isWin,
      });

      assessmentProcess.on('error', (err) => {
        server.config.logger.error(`\x1b[31m[Assessment Portal]\x1b[0m Failed to auto-start: ${err.message}`);
      });

      const cleanup = () => {
        killAssessment();
      };

      process.once('exit', cleanup);
      process.once('SIGINT', cleanup);
      process.once('SIGTERM', cleanup);
      server.httpServer?.once('close', cleanup);
    },
  };
}

function devRequestLoggerPlugin() {
  return {
    name: 'dev-request-logger',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const start = process.hrtime.bigint();
        res.on('finish', () => {
          const url = req.originalUrl || req.url || '/';
          const status = res.statusCode;
          // Backend already logs /api and /uploads; only log frontend page routes or 4xx/5xx frontend asset errors
          const isApiOrUpload = url.startsWith('/api') || url.startsWith('/uploads');
          if (isApiOrUpload) return;

          const isPageNav =
            req.method === 'GET' &&
            !url.includes('.') &&
            !url.startsWith('/@') &&
            !url.startsWith('/node_modules') &&
            !url.startsWith('/src');
          if (!isPageNav && status < 400) return;

          const ms = (Number(process.hrtime.bigint() - start) / 1e6).toFixed(2);
          const time = new Date().toLocaleTimeString('en-GB', { hour12: false });
          const statusColor =
            status >= 500 ? '\x1b[31m' : status >= 400 ? '\x1b[33m' : status >= 300 ? '\x1b[36m' : '\x1b[32m';
          const tag = isPageNav ? '\x1b[35m[UI ROUTE]\x1b[0m' : '\x1b[31m[ASSET ERR]\x1b[0m';
          server.config.logger.info(
            `[${time}] ${tag} ${req.method} ${url} ${statusColor}${status}\x1b[0m (${ms} ms)`
          );
        });
        next();
      });
    },
    handleHotUpdate({ file, server }) {
      const time = new Date().toLocaleTimeString('en-GB', { hour12: false });
      const rel = path.relative(process.cwd(), file);
      server.config.logger.info(`[${time}] \x1b[36m[HMR]\x1b[0m updated ${rel}`);
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [tailwindcss(), react(), autoStartAssessmentPlugin(), devRequestLoggerPlugin()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    allowedHosts: ['.up.railway.app'],
    proxy: mode === 'development' ? {
      '/api': {
        target: process.env.VITE_DEV_API_PROXY || 'http://localhost:5000',
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('error', (err, req) => {
            console.error(`[Frontend] Proxy error on ${req.method} ${req.url}: ${err.message}`);
          });
        },
      },
      '/uploads': {
        target: process.env.VITE_DEV_API_PROXY || 'http://localhost:5000',
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('error', (err, req) => {
            console.error(`[Frontend] Upload proxy error on ${req.method} ${req.url}: ${err.message}`);
          });
        },
      },
    } : undefined,
  },
  preview: { host: true, port: 4173, strictPort: true, allowedHosts: ['.up.railway.app'] },
  build: {
    sourcemap: false,
    target: 'es2022',
    chunkSizeWarningLimit: 450,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('react-router') || id.includes('/react/') || id.includes('/react-dom/')) return 'react';
          if (id.includes('/axios/')) return 'http';
          if (id.includes('/lucide-react/')) return 'icons';
          return 'vendor';
        },
      },
    },
  },
}));
