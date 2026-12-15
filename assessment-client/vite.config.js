import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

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
          const isApiOrUpload = url.startsWith('/api') || url.startsWith('/uploads');
          const isPageNav =
            req.method === 'GET' &&
            !url.includes('.') &&
            !url.startsWith('/@') &&
            !url.startsWith('/node_modules') &&
            !url.startsWith('/src');
          if (!isApiOrUpload && !isPageNav && status < 400) return;

          const ms = (Number(process.hrtime.bigint() - start) / 1e6).toFixed(2);
          const statusColor =
            status >= 500 ? '\x1b[31m' : status >= 400 ? '\x1b[33m' : status >= 300 ? '\x1b[36m' : '\x1b[32m';
          const len = res.getHeader('content-length') || '-';
          server.config.logger.info(
            `${req.method} ${url} ${statusColor}${status}\x1b[0m ${ms} ms - ${len}`
          );
        });
        next();
      });
    },
    handleHotUpdate({ file, server }) {
      const rel = path.relative(process.cwd(), file);
      server.config.logger.info(`\x1b[36m[HMR]\x1b[0m updated ${rel}`);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, '');
  const devPort = parsePositivePort(env.ASSESSMENT_PORT || env.VITE_PORT || env.PORT, 5174);
  const previewPort = parsePositivePort(env.VITE_PREVIEW_PORT || env.ASSESSMENT_PORT || env.PORT, 4174);
  const allowedHosts = resolveAllowedHosts(env.VITE_ALLOWED_HOSTS || process.env.VITE_ALLOWED_HOSTS);
  const apiProxyTarget = (env.VITE_DEV_API_PROXY || env.VITE_API_BASE_URL || 'http://localhost:5000').replace(/\/$/, '');

  return {
    base: env.VITE_BASE_PATH || process.env.VITE_BASE_PATH || (process.env.VERCEL ? '/' : mode === 'production' ? '/assessment/' : '/'),
    plugins: [react(), tailwindcss(), devRequestLoggerPlugin()],
    server: {
      host: true,
      port: devPort,
      strictPort: true,
      allowedHosts,
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
          xfwd: true,
          configure: (proxy) => {
            proxy.on('error', (err, req) => {
              console.error(`[Assessment] Proxy error on ${req.method} ${req.url}: ${err.message}`);
            });
          },
        },
        '/uploads': {
          target: apiProxyTarget,
          changeOrigin: true,
          xfwd: true,
          configure: (proxy) => {
            proxy.on('error', (err, req) => {
              console.error(`[Assessment] Upload proxy error on ${req.method} ${req.url}: ${err.message}`);
            });
          },
        },
      },
    },
    preview: {
      host: true,
      port: previewPort,
      strictPort: true,
      allowedHosts,
    },
  };
});
