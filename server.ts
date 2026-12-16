import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import express from 'express';
import {createApp, errorHandler} from './server/app.ts';
import {pool} from './server/config/db.ts';
import {env} from './server/config/env.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = createApp();

  if (!env.isProduction && !env.isTest) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api')) {
          next();
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.use(errorHandler);

  // NFR-02: serve over HTTPS when a certificate is configured (see `npm run cert`).
  const useHttps = Boolean(env.https.keyFile && env.https.certFile);
  const server = useHttps
    ? https
        .createServer(
          {key: fs.readFileSync(env.https.keyFile), cert: fs.readFileSync(env.https.certFile)},
          app
        )
        .listen(env.port, '0.0.0.0')
    : app.listen(env.port, '0.0.0.0');

  server.on('listening', () => {
    const scheme = useHttps ? 'https' : 'http';
    console.log(`Clinic Appointment Server listening on ${scheme}://localhost:${env.port}`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
