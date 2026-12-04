import { Router } from 'express';

export const healthRouter = Router();

// Return API liveness status and synthetic-data disclaimer flag.
healthRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'siloflow-backend',
    syntheticDataOnly: true,
    timestamp: new Date().toISOString(),
  });
});
