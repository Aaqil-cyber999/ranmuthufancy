import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';

export interface AppError extends Error {
  statusCode?: number;
  isOperational?: boolean;
}

export const errorHandler = (err: AppError, req: Request, res: Response, _next: NextFunction) => {
  const statusCode = err.statusCode || 500;
  const isOperational = statusCode < 500;
  const isDev = process.env.NODE_ENV === 'development';

  if (isOperational) {
    logger.warn('Request failed', { method: req.method, url: req.url, statusCode, message: err.message });
  } else {
    // Unexpected server error: log full details, but never leak internals to the client.
    logger.error('Unhandled error', { method: req.method, url: req.url, message: err.message, stack: err.stack });
  }

  res.status(statusCode).json({
    message: isOperational || isDev ? err.message || 'Internal Server Error' : 'Internal server error',
    ...(isDev && statusCode >= 500 && { detail: err.message }),
  });
};

export const createError = (statusCode: number, message: string): AppError => {
  const error: AppError = new Error(message);
  error.statusCode = statusCode;
  error.isOperational = true;
  return error;
};
