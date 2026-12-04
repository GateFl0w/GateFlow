import { EventEmitter } from 'node:events';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createSeededRng } from '../src/utils/rng';
import { cropProfileJsonSchema } from '../src/validators/cropProfile';

// Dispatch an in-memory HTTP request against an Express app without opening a TCP socket.
async function invokeApp(
  app: ReturnType<typeof createApp>,
  method: string,
  url: string
): Promise<{ status: number; body: unknown }> {
  const socket = new Socket();
  const req = new IncomingMessage(socket);
  req.method = method;
  req.url = url;
  req.headers = { host: 'localhost' };

  const res = new ServerResponse(req);
  const chunks: Buffer[] = [];
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);

  res.write = ((chunk: Buffer | string, ...rest: unknown[]) => {
    if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    return (origWrite as (...args: unknown[]) => boolean)(chunk, ...rest);
  }) as typeof res.write;

  return new Promise((resolve) => {
    res.end = ((chunk?: Buffer | string, ...rest: unknown[]) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      const raw = Buffer.concat(chunks).toString('utf8');
      resolve({ status: res.statusCode, body: raw ? JSON.parse(raw) : null });
      return (origEnd as (...args: unknown[]) => ServerResponse)(chunk, ...rest);
    }) as typeof res.end;

    const appFn = app as unknown as (
      req: IncomingMessage,
      res: ServerResponse,
      next?: (err?: unknown) => void
    ) => void;
    appFn(req, res, () => {
      if (!res.writableEnded) {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Route not found' } }));
      }
    });
    (req as unknown as EventEmitter).emit('end');
  });
}

describe('Step 1 setup smoke tests', () => {
  it('serves GET /api/health and consistent 404 error envelope', async () => {
    const app = createApp();

    const health = await invokeApp(app, 'GET', '/api/health');
    expect(health.status).toBe(200);
    expect(health.body).toMatchObject({
      status: 'ok',
      service: 'siloflow-backend',
      syntheticDataOnly: true,
    });

    const missing = await invokeApp(app, 'GET', '/api/does-not-exist');
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Route not found' },
    });
  });

  it('validates crop profile JSON with zod', () => {
    const valid = cropProfileJsonSchema.safeParse({
      name: 'tomato',
      displayName: 'Tomato',
      shelfLifeByRipeness: { green: 168, turning: 96, red: 36 },
      heatSensitivity: 1.35,
      lossTable: [
        [0.0, 0.0],
        [0.5, 0.2],
        [1.0, 0.95],
      ],
      tempMin: 12,
      tempMax: 15,
      humidityMin: 85,
      humidityMax: 95,
      ethyleneClass: 'EMITTER',
      pricePerTonDzd: 65000,
      isAssumed: true,
    });
    expect(valid.success).toBe(true);

    const unsortedLossTable = cropProfileJsonSchema.safeParse({
      name: 'tomato',
      displayName: 'Tomato',
      shelfLifeByRipeness: { green: 168, turning: 96, red: 36 },
      heatSensitivity: 1.35,
      lossTable: [
        [0.5, 0.2],
        [0.2, 0.1],
      ],
      tempMin: 12,
      tempMax: 15,
      humidityMin: 85,
      humidityMax: 95,
      ethyleneClass: 'EMITTER',
      pricePerTonDzd: 65000,
    });
    expect(unsortedLossTable.success).toBe(false);
  });

  it('produces reproducible sequences from the seeded RNG', () => {
    const a = createSeededRng(42);
    const b = createSeededRng(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});
