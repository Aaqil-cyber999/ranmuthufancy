import { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';

type Level = 'info' | 'warn' | 'error';

// The backend runs as a Windows service (NSSM). It also appends every log line
// to logs\backend.log (repo root, next to the NSSM console captures) so there
// is a reliable on-disk history. Logging is best-effort and must never crash
// the app. From server\dist\utils three levels up is the repo root.
const logDir = path.join(__dirname, '..', '..', '..', 'logs');
const logFile = path.join(logDir, 'backend.log');
try {
  fs.mkdirSync(logDir, { recursive: true });
} catch {
  /* non-fatal */
}

function write(level: Level, message: string, meta?: Record<string, unknown>) {
  const line = JSON.stringify({
    level,
    message,
    timestamp: new Date().toISOString(),
    ...(meta || {}),
  });
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
  try {
    fs.appendFileSync(logFile, line + '\n', { encoding: 'utf8' });
  } catch {
    /* logging must never crash the app */
  }
}

export const logger = {
  info: (message: string, meta?: Record<string, unknown>) => write('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => write('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => write('error', message, meta),
};

// Request logging middleware — never logs bodies, authorization headers, or tokens.
export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    logger.info('request', {
      method: req.method,
      path: req.originalUrl.split('?')[0],
      status: res.statusCode,
      durationMs: duration,
    });
  });
  next();
}
