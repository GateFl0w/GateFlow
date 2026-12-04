import 'dotenv/config';
import { createApp } from './app';
import { prisma } from './db';

const port = Number(process.env.PORT) || 3001;
const app = createApp();

// Start the HTTP server and handle graceful shutdown of Prisma.
const server = app.listen(port, () => {
  console.log(`SiloFlow API listening on http://localhost:${port}/api`);
});

// Disconnect Prisma cleanly when receiving termination signals.
async function shutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}, closing server...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
