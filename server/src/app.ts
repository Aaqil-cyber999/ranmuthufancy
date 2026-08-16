import dotenv from 'dotenv';
import path from 'path';

// Load the backend's own environment file regardless of the current working
// directory (e.g. when PM2 starts the process from the repository root).
// Never falls back to a different .env in the process working directory.
dotenv.config({ path: path.join(__dirname, '..', '.env') });

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import routes from './routes';
import { errorHandler } from './middleware/errorHandler';
import { logger, requestLogger } from './utils/logger';
import { validateEnv, isTest } from './config/env';

validateEnv();

// Fix PostgreSQL BigInt serialization
(BigInt.prototype as any).toJSON = function () {
  return Number(this);
};

const app = express();

app.set('trust proxy', 1);

// HSTS is disabled: the server is served over plain HTTP on the LAN, and
// advertising Strict-Transport-Security without TLS can hard-pin clients to
// https:// and cause ERR_SSL_PROTOCOL_ERROR blank pages (http->https upgrade).
app.use(helmet({
  hsts: false,
  contentSecurityPolicy: false,
}));

app.use((req, res, next) => {
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "base-uri 'self'",
      "font-src 'self' https: data:",
      "form-action 'self'",
      "frame-ancestors 'self'",
      "img-src 'self' data:",
      "object-src 'none'",
      "script-src 'self'",
      "script-src-attr 'none'",
      "style-src 'self' https: 'unsafe-inline'",
      "connect-src 'self'",
    ].join('; ')
  );
  next();
});

app.use(cors({
  // Reflect the request's Origin. The SPA is served on port 3000 and calls the
  // API on port 5000, so the browser Origin differs from the API host by port
  // (and, on the LAN, by the server's IP). Auth uses Authorization: Bearer
  // headers, not cookies, so reflecting any Origin is safe for this LAN POS and
  // keeps it working no matter what IP the server has.
  origin: true,
  credentials: true,
}));

// General API rate limit: 300 requests / 15 min per IP (small POS, bursty scans).
// Only an explicit test run (VITEST=true) may relax the limit, never NODE_ENV alone.
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest() ? 100000 : 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many requests, please try again later.' },
});

// JSON bodies are small (no file uploads); keep the limit low to prevent memory abuse.
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

app.use(requestLogger);
app.use('/api', generalLimiter);

app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

// Serve frontend static files in production
if (process.env.NODE_ENV === 'production') {
  const clientDist = path.join(__dirname, '../../client/dist');
  app.use(express.static(clientDist));
}

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

app.use('/api', routes);

// SPA fallback: serve index.html for any non-API route
if (process.env.NODE_ENV === 'production') {
  const clientDist = path.join(__dirname, '../../client/dist');
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
      return next();
    }
    // Never let index.html be cached: hashed asset names change on every build,
    // so a stale cached HTML would reference chunks that no longer exist and
    // lazy routes would fail to load (blank page until manual refresh).
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use(errorHandler);

export default app;
export { logger };
