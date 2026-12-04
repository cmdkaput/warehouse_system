import express from 'express';
import { createApiRouter } from './api/routes.js';
import { errorHandler, notFound } from './api/middleware.js';

export function createApp(container) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));
  app.use('/api', createApiRouter(container));
  app.use('/api', notFound);

  // Веб-інтерфейс (SPA) — статичні файли
  app.use(express.static(container.config.publicDir));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile('index.html', { root: container.config.publicDir }));

  app.use(errorHandler);
  return app;
}
