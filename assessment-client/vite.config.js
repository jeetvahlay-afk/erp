import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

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

export default defineConfig({
  plugins: [react(), tailwindcss(), devRequestLoggerPlugin()],
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('error', (err, req) => {
            console.error(`[Assessment] Proxy error on ${req.method} ${req.url}: ${err.message}`);
          });
        },
      },
      '/uploads': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('error', (err, req) => {
            console.error(`[Assessment] Upload proxy error on ${req.method} ${req.url}: ${err.message}`);
          });
        },
      },
    },
  },
});
