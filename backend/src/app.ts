import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import { ZodError } from 'zod';
import { allocateRouter } from './routes/allocate';
import { decisionsRouter } from './routes/decisions';
import { healthRouter } from './routes/health';
import { opsRouter } from './routes/ops';
import { receivingRouter } from './routes/receiving';
import { AppError, formatErrorResponse } from './utils/errors';

// Build and configure the Express application without binding a network port.
export function createApp(): express.Express {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', healthRouter);
  app.use('/api', allocateRouter);
  app.use('/api', receivingRouter);
  app.use('/api', decisionsRouter);
  app.use('/api', opsRouter);

  // Return 404 in canonical error shape for unmatched routes.
  app.use((_req, res) => {
    res.status(404).json(formatErrorResponse('NOT_FOUND', 'Route not found'));
  });

  // Format Zod, AppError, and unexpected errors into { error: { code, message } }.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json(formatErrorResponse(err.code, err.message));
      return;
    }

    if (err instanceof ZodError) {
      const details = err.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');
      res.status(400).json(formatErrorResponse('VALIDATION_ERROR', details));
      return;
    }

    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json(formatErrorResponse('INTERNAL_ERROR', message));
  });

  return app;
}
