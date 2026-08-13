import { Router, Response } from 'express';
import { body } from 'express-validator';
import bcrypt from 'bcryptjs';
import prisma from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { validate } from '../middleware/validate';
import { createError } from '../middleware/errorHandler';
import { getPagination, getPaginationMeta, buildSearchWhere, PaginationQuery } from '../utils/pagination';
import { txn } from '../utils/txn';

const router = Router();
router.use(authenticate);
router.use(authorize('ADMIN'));

router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const { page, limit, skip, orderBy } = getPagination(req.query as PaginationQuery);
    const { search, role } = req.query;

    const where: any = {};
    if (search) {
      where.OR = buildSearchWhere(search as string, ['email', 'firstName', 'lastName', 'phone']).OR;
    }
    if (role) where.role = role;

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true, email: true, firstName: true, lastName: true,
          phone: true, role: true, isActive: true, avatar: true,
          lastLoginAt: true, createdAt: true,
          _count: { select: { sales: true, activityLogs: true } },
        },
        skip, take: limit, orderBy,
      }),
      prisma.user.count({ where }),
    ]);

    res.json({ data: users, pagination: getPaginationMeta(total, page, limit) });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch users' });
  }
});

router.post(
  '/',
  [
    body('email').isEmail().withMessage('Valid email is required'),
    body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
    body('firstName').notEmpty().withMessage('First name is required'),
    body('lastName').notEmpty().withMessage('Last name is required'),
    body('role').isIn(['ADMIN', 'CASHIER', 'STORE_MANAGER']).withMessage('Valid role is required'),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const { email, password, firstName, lastName, phone, role } = req.body;

      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) throw createError(409, 'Email already registered');

      const hashedPassword = await bcrypt.hash(password, 12);

      const user = await prisma.user.create({
        data: { email, password: hashedPassword, firstName, lastName, phone, role },
        select: {
          id: true, email: true, firstName: true, lastName: true,
          phone: true, role: true, isActive: true, createdAt: true,
        },
      });

      await prisma.activityLog.create({
        data: {
          userId: req.user!.id,
          action: 'CREATE',
          entity: 'User',
          entityId: user.id,
          details: `Created user ${user.email} with role ${user.role}`,
        },
      });

      res.status(201).json({ message: 'User created', data: user });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to create user' });
    }
  }
);

router.put(
  '/:id',
  [
    body('email').optional().isEmail().withMessage('Valid email is required'),
    body('firstName').optional().notEmpty().withMessage('First name cannot be empty'),
    body('lastName').optional().notEmpty().withMessage('Last name cannot be empty'),
    body('role').optional().isIn(['ADMIN', 'CASHIER', 'STORE_MANAGER']).withMessage('Valid role required'),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const user = await prisma.user.findUnique({ where: { id: req.params.id } });
      if (!user) throw createError(404, 'User not found');

      const { email, firstName, lastName, phone, role, isActive, avatar } = req.body;

      if (email && email !== user.email) {
        const existing = await prisma.user.findUnique({ where: { email } });
        if (existing) throw createError(409, 'Email already in use');
      }

      const updateData: any = {};
      if (email !== undefined) updateData.email = email;
      if (firstName !== undefined) updateData.firstName = firstName;
      if (lastName !== undefined) updateData.lastName = lastName;
      if (phone !== undefined) updateData.phone = phone;
      if (role !== undefined) updateData.role = role;
      if (isActive !== undefined) updateData.isActive = isActive;
      if (avatar !== undefined) updateData.avatar = avatar;

      if (req.body.password) {
        updateData.password = await bcrypt.hash(req.body.password, 12);
      }

      const updated = await prisma.user.update({
        where: { id: req.params.id },
        data: updateData,
        select: {
          id: true, email: true, firstName: true, lastName: true,
          phone: true, role: true, isActive: true, createdAt: true,
        },
      });

      res.json({ message: 'User updated', data: updated });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to update user' });
    }
  }
);

router.delete('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!user) throw createError(404, 'User not found');

    if (user.id === req.user!.id) {
      throw createError(400, 'Cannot delete yourself');
    }

    // Permanent delete: remove the user together with all records that
    // reference them (sales, returns, held bills, activity logs, refresh
    // tokens) so no orphaned FK rows remain.
    await txn(async (tx) => {
      await tx.refreshToken.deleteMany({ where: { userId: user.id } });
      await tx.activityLog.deleteMany({ where: { userId: user.id } });
      await tx.heldBill.deleteMany({ where: { userId: user.id } });
      await tx.return.deleteMany({ where: { userId: user.id } });
      await tx.sale.deleteMany({ where: { userId: user.id } });
      await tx.user.delete({ where: { id: user.id } });
    });

    res.json({ message: 'User deleted permanently' });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to delete user' });
  }
});

router.get('/:id/logs', async (req: AuthRequest, res: Response) => {
  try {
    const { page, limit, skip } = getPagination(req.query as PaginationQuery, 'createdAt');

    const user = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!user) throw createError(404, 'User not found');

    const [logs, total] = await Promise.all([
      prisma.activityLog.findMany({
        where: { userId: req.params.id },
        skip, take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.activityLog.count({ where: { userId: req.params.id } }),
    ]);

    res.json({ data: logs, pagination: getPaginationMeta(total, page, limit) });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to fetch activity logs' });
  }
});

export default router;
