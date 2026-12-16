import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import {csrfProtection} from './middleware/csrf.ts';
import {errorHandler} from './middleware/errorHandler.ts';
import {apiRateLimiter} from './middleware/rateLimit.ts';
import apiRouter from './routes/index.ts';
import {AppError} from './utils/policy.ts';

export {errorHandler};

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );

  app.use(express.json({limit: '100kb'}));
  app.use(cookieParser());

  app.use('/api', apiRateLimiter);
  app.use('/api', csrfProtection);
  app.use('/api', apiRouter);

  app.use('/api/*', (_req, _res, next) => {
    next(new AppError(404, 'API endpoint not found.', 'NOT_FOUND'));
  });

  return app;
}
