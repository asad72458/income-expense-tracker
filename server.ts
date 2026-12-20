import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bookingsHandler from './api/bookings.ts';
import customersHandler from './api/customers.ts';
import dashboardHandler from './api/dashboard.ts';
import expensesHandler from './api/expenses.ts';
import healthHandler from './api/health.ts';
import reportsHandler from './api/reports.ts';
import salesHandler from './api/sales.ts';
import settingsHandler from './api/settings.ts';
import staffHandler from './api/staff.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolvePort(): number {
  const portArgIndex = process.argv.indexOf('--port');
  if (portArgIndex !== -1 && process.argv[portArgIndex + 1]) {
    const parsed = Number(process.argv[portArgIndex + 1]);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  return Number(process.env.PORT) || 3000;
}

async function startServer() {
  const app = express();
  const port = resolvePort();
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '6mb' }));

  // Mount the exact same Neon API handlers used by Vercel Serverless Functions
  app.all('/api/health', (req, res) => {
    void healthHandler(req, res);
  });
  app.all('/api/dashboard', (req, res) => {
    void dashboardHandler(req, res);
  });
  app.all('/api/bookings', (req, res) => {
    void bookingsHandler(req, res);
  });
  app.all('/api/customers', (req, res) => {
    void customersHandler(req, res);
  });
  app.all('/api/sales', (req, res) => {
    void salesHandler(req, res);
  });
  app.all('/api/expenses', (req, res) => {
    void expensesHandler(req, res);
  });
  app.all('/api/staff', (req, res) => {
    void staffHandler(req, res);
  });
  app.all('/api/reports', (req, res) => {
    void reportsHandler(req, res);
  });
  app.all('/api/settings', (req, res) => {
    void settingsHandler(req, res);
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Biryani House server listening on http://0.0.0.0:${port}`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

void startServer();
