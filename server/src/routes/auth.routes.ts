import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import rateLimit from 'express-rate-limit';
import { body } from 'express-validator';
import prisma from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { createError } from '../middleware/errorHandler';
import { logger } from '../utils/logger';
import { isTest } from '../config/env';

const router = Router();

const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

const ACCESS_TTL = (process.env.JWT_EXPIRES_IN || '15m') as any;
const REFRESH_TTL = (process.env.JWT_REFRESH_EXPIRES_IN || '30d') as any;
const REFRESH_MS = 30 * 24 * 60 * 60 * 1000; // 30 days, keep aligned with REFRESH_TTL

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest() ? 1000 : 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many login attempts. Please try again in 15 minutes.' },
});

const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest() ? 1000 : 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many refresh attempts. Please login again.' },
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: isTest() ? 1000 : 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many sign-up attempts. Please try again later.' },
});

const generateAccessToken = (userId: string) =>
  jwt.sign({ userId }, process.env.JWT_SECRET!, { expiresIn: ACCESS_TTL });

const generateRefreshToken = (userId: string) =>
  jwt.sign({ userId }, process.env.JWT_REFRESH_SECRET!, { expiresIn: REFRESH_TTL });

async function issueTokens(userId: string, meta: { userAgent?: string; ipAddress?: string }) {
  const accessToken = generateAccessToken(userId);
  const refreshToken = generateRefreshToken(userId);
  const expiresAt = new Date(Date.now() + REFRESH_MS);

  // Opportunistically prune this user's expired/revoked tokens.
  await prisma.refreshToken.deleteMany({
    where: { userId, OR: [{ revokedAt: { not: null } }, { expiresAt: { lt: new Date() } }] },
  }).catch(() => {});

  await prisma.refreshToken.create({
    data: {
      tokenHash: hashToken(refreshToken),
      userId,
      userAgent: meta.userAgent || null,
      ipAddress: meta.ipAddress || null,
      expiresAt,
    },
  });

  return { accessToken, refreshToken };
}

router.post(
  '/login',
  loginLimiter,
  [
    body('email').isEmail().withMessage('Valid email is required'),
    body('password').notEmpty().withMessage('Password is required'),
  ],
  validate,
  async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body;

      const user = await prisma.user.findUnique({ where: { email } });
      if (!user) {
        throw createError(401, 'Invalid email or password');
      }

      if (!user.isActive) {
        throw createError(403, 'Account is deactivated. Contact administrator.');
      }

      const isPasswordValid = await bcrypt.compare(password, user.password);
      if (!isPasswordValid) {
        throw createError(401, 'Invalid email or password');
      }

      const tokens = await issueTokens(user.id, {
        userAgent: req.headers['user-agent'] || undefined,
        ipAddress: req.ip,
      });

      await prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });

      await prisma.activityLog.create({
        data: {
          userId: user.id,
          action: 'LOGIN',
          entity: 'User',
          entityId: user.id,
          details: 'User logged in',
          ipAddress: req.ip,
        },
      });

      res.json({
        message: 'Login successful',
        data: {
          user: {
            id: user.id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            role: user.role,
            avatar: user.avatar,
          },
          ...tokens,
        },
      });
    } catch (error: any) {
      if (error.statusCode) {
        return res.status(error.statusCode).json({ message: error.message });
      }
      logger.error('Login failed unexpectedly', { error: error.message });
      res.status(500).json({ message: 'Login failed' });
    }
  }
);

router.post(
  '/register',
  registerLimiter,
  [
    body('email').isEmail().withMessage('Valid email is required'),
    body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
    body('firstName').notEmpty().withMessage('First name is required'),
    body('lastName').notEmpty().withMessage('Last name is required'),
  ],
  validate,
  async (req: Request, res: Response) => {
    try {
      const { email, password, firstName, lastName, phone } = req.body;

      const existingUser = await prisma.user.findUnique({ where: { email } });
      if (existingUser) {
        throw createError(409, 'Email already registered');
      }

      const hashedPassword = await bcrypt.hash(password, 12);

      const user = await prisma.user.create({
        data: {
          email,
          password: hashedPassword,
          firstName,
          lastName,
          phone,
          role: 'CASHIER',
          isActive: false,
        },
        select: {
          id: true, email: true, firstName: true, lastName: true,
          phone: true, role: true, isActive: true, createdAt: true,
        },
      });

      await prisma.activityLog.create({
        data: {
          userId: user.id,
          action: 'SIGNUP',
          entity: 'User',
          entityId: user.id,
          details: `Account registered and awaiting approval (${user.email})`,
          ipAddress: req.ip,
        },
      });

      res.status(201).json({
        message: 'Account created. An administrator must approve your account before you can sign in.',
        data: user,
      });
    } catch (error: any) {
      if (error.statusCode) {
        return res.status(error.statusCode).json({ message: error.message });
      }
      logger.error('Registration failed unexpectedly', { error: error.message });
      res.status(500).json({ message: 'Registration failed' });
    }
  }
);

router.post('/refresh', refreshLimiter, async (req: Request, res: Response) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      throw createError(400, 'Refresh token is required');
    }

    let decoded: { userId: string };
    try {
      decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET!) as { userId: string };
    } catch {
      throw createError(401, 'Invalid refresh token');
    }

    const tokenHash = hashToken(refreshToken);
    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });

    // Unknown token: treat as invalid.
    if (!stored) {
      throw createError(401, 'Invalid refresh token');
    }

    // Reuse detection: a token that was already rotated (replaced) was presented again.
    // This indicates the token is compromised — revoke the entire family.
    if (stored.replacedByTokenId || stored.revokedAt) {
      logger.warn('Refresh token reuse detected; revoking token family', { userId: stored.userId });
      await prisma.refreshToken.updateMany({
        where: { userId: stored.userId },
        data: { revokedAt: new Date() },
      });
      throw createError(401, 'Invalid refresh token');
    }

    if (stored.expiresAt < new Date()) {
      throw createError(401, 'Refresh token expired');
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw createError(401, 'Invalid refresh token');
    }

    // Rotate: issue a new token and invalidate the presented one.
    const tokens = await issueTokens(user.id, {
      userAgent: req.headers['user-agent'] || undefined,
      ipAddress: req.ip,
    });

    const newStored = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(tokens.refreshToken) },
    });

    await prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date(), replacedByTokenId: newStored?.id || null },
    });

    res.json({ message: 'Token refreshed', data: tokens });
  } catch (error: any) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    res.status(401).json({ message: 'Invalid refresh token' });
  }
});

router.post('/logout', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { refreshToken } = req.body;
    if (refreshToken) {
      await prisma.refreshToken.updateMany({
        where: { tokenHash: hashToken(refreshToken), userId: req.user!.id },
        data: { revokedAt: new Date() },
      });
    }

    await prisma.activityLog.create({
      data: {
        userId: req.user!.id,
        action: 'LOGOUT',
        entity: 'User',
        entityId: req.user!.id,
        details: 'User logged out',
        ipAddress: req.ip,
      },
    });
    res.json({ message: 'Logged out successfully' });
  } catch (error: any) {
    res.status(500).json({ message: 'Logout failed' });
  }
});

router.get('/me', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true, email: true, firstName: true, lastName: true,
        phone: true, role: true, avatar: true, isActive: true,
        lastLoginAt: true, createdAt: true,
      },
    });
    res.json({ data: user });
  } catch (error: any) {
    logger.error('Failed to fetch profile', { error: error.message });
    res.status(500).json({ message: 'Failed to get profile' });
  }
});

router.put(
  '/me/password',
  authenticate,
  [
    body('currentPassword').notEmpty().withMessage('Current password is required'),
    body('newPassword').isLength({ min: 6 }).withMessage('New password must be at least 6 characters'),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const { currentPassword, newPassword } = req.body;

      const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
      if (!user) {
        throw createError(404, 'User not found');
      }

      const isCurrentValid = await bcrypt.compare(currentPassword, user.password);
      if (!isCurrentValid) {
        throw createError(400, 'Current password is incorrect');
      }

      const hashedPassword = await bcrypt.hash(newPassword, 12);
      await prisma.user.update({
        where: { id: user.id },
        data: { password: hashedPassword },
      });

      // Invalidate all existing refresh tokens after a password change.
      await prisma.refreshToken.updateMany({
        where: { userId: user.id },
        data: { revokedAt: new Date() },
      });

      res.json({ message: 'Password updated successfully' });
    } catch (error: any) {
      if (error.statusCode) {
        return res.status(error.statusCode).json({ message: error.message });
      }
      res.status(500).json({ message: 'Failed to update password' });
    }
  }
);

export default router;
