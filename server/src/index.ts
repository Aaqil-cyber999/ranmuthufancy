import app from './app';
import prisma from './config/database';
import { logger } from './utils/logger';

const PORT = Number(process.env.PORT) || 5000;

app.listen(PORT, '0.0.0.0', () => {
  logger.info(`POS Server running on port ${PORT}`, { env: process.env.NODE_ENV || 'development' });
});

// Keep the remote Supabase pool warm: the Tokyo pooler closes idle connections,
// and re-establishing one costs ~1.2s on the first request after a pause.
// A periodic ping holds the pool open so sales don't pay that latency.
setInterval(() => {
  prisma.$queryRaw`SELECT 1`.catch((err) => logger.warn('DB keep-alive ping failed', { error: err.message }));
}, 60_000).unref();
