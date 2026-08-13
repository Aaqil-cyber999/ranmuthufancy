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
import { validateEnv, getAllowedOrigins, isTest } from './config/env';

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
  contentSecurityPolicy: {
    directives: {
      // Remove the default 'upgrade-insecure-requests' directive: on a plain-HTTP
      // LAN server it rewrites http:// asset URLs to https:// and causes
      // ERR_SSL_PROTOCOL_ERROR blank pages. The rest of helmet's CSP stays.
      'upgrade-insecure-requests': null,
    },
  },
}));

app.use(cors({
  // Explicit allow-list only. In production the SPA is served by this server,
  // so the browser talks to the API same-origin; CORS_ORIGINS must still be
  // configured explicitly (the server refuses to boot in production without it).
  origin(origin, callback) {
    const allowed = getAllowedOrigins();
    if (!origin) return callback(null, false);
    if (allowed.includes(origin)) return callback(null, true);
    return callback(null, false);
  },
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
