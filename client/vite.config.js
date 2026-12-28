import { defineConfig, loadEnv } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { spawn, exec } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { visualizer } from 'rollup-plugin-visualizer';
import viteCompression from 'vite-plugin-compression';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const parsePositivePort = (value, fallback) => {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 && num <= 65535 ? num : fallback;
};

const resolveAllowedHosts = (rawHosts) => {
  const value = String(rawHosts || '').trim();
  if (value === '*' || value.toLowerCase() === 'true') return true;
  if (!value && process.env.PORT) return true;
  const extras = value
    ? value.split(',').map((h) => h.trim()).filter(Boolean)
    : [];
  return [...new Set(['localhost', '127.0.0.1', ...extras])];
};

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

function autoStartAssessmentPlugin(assessmentPort = 5174) {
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
      const inUse = await isPortActive(assessmentPort);
      if (inUse) {
        server.config.logger.info(`\x1b[36m[Assessment Portal]\x1b[0m Port ${assessmentPort} active — portal already running.`);
        return;
      }

      server.config.logger.info(`\x1b[36m[Assessment Portal]\x1b[0m Automatically launching assessment portal at http://localhost:${assessmentPort} ...`);
      const isWin = process.platform === 'win32';
      assessmentProcess = spawn(isWin ? 'npm.cmd' : 'npm', ['run', 'dev'], {
        cwd: assessmentDir,
        env: { ...process.env, PORT: String(assessmentPort), VITE_PORT: String(assessmentPort) },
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

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, '');
  const devPort = parsePositivePort(env.VITE_PORT || env.PORT || process.env.PORT, 5173);
  const previewPort = parsePositivePort(env.VITE_PREVIEW_PORT || env.PORT || process.env.PORT, 4173);
  const assessmentPort = parsePositivePort(env.VITE_ASSESSMENT_PORT, 5174);
  const allowedHosts = resolveAllowedHosts(env.VITE_ALLOWED_HOSTS || process.env.VITE_ALLOWED_HOSTS);
  const apiProxyTarget = (env.VITE_DEV_API_PROXY || env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

  const analyzeBundle = process.env.ANALYZE === 'true';
  const plugins = [
    tailwindcss(),
    react(),
    autoStartAssessmentPlugin(assessmentPort),
    devRequestLoggerPlugin(),
  ];
  if (mode === 'production') {
    plugins.push(
      viteCompression({ algorithm: 'gzip', ext: '.gz', threshold: 1024 }),
      viteCompression({ algorithm: 'brotliCompress', ext: '.br', threshold: 1024 }),
    );
  }
  if (analyzeBundle) {
    plugins.push(
      visualizer({
        filename: path.resolve(__dirname, 'dist/stats.html'),
        gzipSize: true,
        brotliSize: true,
        open: false,
      }),
    );
  }

  return {
    plugins,
    server: {
      host: true,
      port: devPort,
      strictPort: true,
      allowedHosts,
      proxy: mode === 'development' ? {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
          xfwd: true,
          agent: new http.Agent({ keepAlive: true }),
          configure: (proxy) => {
            proxy.on('error', (err, req) => {
              console.error(`[Frontend] Proxy error on ${req.method} ${req.url}: ${err.message}`);
            });
          },
        },
        '/uploads': {
          target: apiProxyTarget,
          changeOrigin: true,
          xfwd: true,
          agent: new http.Agent({ keepAlive: true }),
          configure: (proxy) => {
            proxy.on('error', (err, req) => {
              console.error(`[Frontend] Upload proxy error on ${req.method} ${req.url}: ${err.message}`);
            });
          },
        },
      } : undefined,
    },
    preview: { host: true, port: previewPort, strictPort: true, allowedHosts },
    build: {
      sourcemap: false,
      target: 'es2022',
      chunkSizeWarningLimit: 450,
      rollupOptions: {
        output: {
          manualChunks(id) {
            const normalizedId = id.replace(/\\/g, '/');
            if (!normalizedId.includes('node_modules')) return undefined;
            if (
              normalizedId.includes('/pdfmake/')
              || normalizedId.includes('/jszip/')
              || normalizedId.includes('/three/')
            ) {
              return undefined;
            }
            if (
              normalizedId.includes('react-router')
              || normalizedId.includes('/react/')
              || normalizedId.includes('/react-dom/')
            ) {
              return 'react';
            }
            if (normalizedId.includes('/axios/')) return 'http';
            if (normalizedId.includes('/lucide-react/')) return 'icons';
            return 'vendor';
          },
        },
      },
    },
  };
});
