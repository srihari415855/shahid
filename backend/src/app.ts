import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './config/env.js';
import { authRouter } from './routes/auth.routes.js';
import { portalRouter } from './routes/portal.routes.js';
import { buyerRouter } from './routes/buyer.routes.js';
import { consumerRouter } from './routes/consumer.routes.js';
import { guestRouter } from './routes/guest.routes.js';
import { irrigationRouter } from './routes/irrigation.routes.js';
import { errorHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.frontendOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'agrinex-backend' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api', irrigationRouter);
  app.use('/api', buyerRouter);
  app.use('/api', consumerRouter);
  app.use('/api', guestRouter);
  app.use('/api', portalRouter);

  const moduleDir = dirname(fileURLToPath(import.meta.url));
  const bundledFrontend = resolve(moduleDir, '../public');
  const frontendDist = existsSync(resolve(bundledFrontend, 'index.html'))
    ? bundledFrontend
    : resolve(moduleDir, '../../frontend/dist');
  app.use(express.static(frontendDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) { next(); return; }
    res.sendFile(resolve(frontendDist, 'index.html'));
  });

  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint not found.' });
  });

  app.use(errorHandler);

  return app;
}
