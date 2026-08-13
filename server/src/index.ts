import app from './app';
import { logger } from './utils/logger';

const PORT = Number(process.env.PORT) || 5000;

app.listen(PORT, '0.0.0.0', () => {
  logger.info(`POS Server running on port ${PORT}`, { env: process.env.NODE_ENV || 'development' });
});
