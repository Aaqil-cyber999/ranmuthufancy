import { Router, Response } from 'express';
import { body } from 'express-validator';
import prisma from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { validate } from '../middleware/validate';
import { createError } from '../middleware/errorHandler';
import { getPagination, getPaginationMeta, buildSearchWhere, PaginationQuery } from '../utils/pagination';

const router = Router();
router.use(authenticate);
// Read-only for CASHIER; all mutations require a privileged role.
router.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'OPTIONS') return authorize('ADMIN', 'STORE_MANAGER')(req, res, next);
  return next();
});

router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const { page, limit, skip, orderBy } = getPagination(req.query as PaginationQuery);
    const { search } = req.query;

    const where: any = { isActive: true };
    if (search) {
      where.OR = buildSearchWhere(search as string, ['name', 'email', 'phone']).OR;
    }

    const [customers, total] = await Promise.all([
      prisma.customer.findMany({
        where,
        include: { _count: { select: { sales: true } } },
        skip, take: limit, orderBy,
      }),
      prisma.customer.count({ where }),
    ]);

    res.json({ data: customers, pagination: getPaginationMeta(total, page, limit) });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch customers' });
  }
});

router.get('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const customer = await prisma.customer.findUnique({
      where: { id: req.params.id },
      include: {
        sales: {
          take: 20,
          orderBy: { createdAt: 'desc' },
          include: { items: true },
        },
        _count: { select: { sales: true } },
      },
    });
    if (!customer) throw createError(404, 'Customer not found');
    res.json({ data: customer });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to fetch customer' });
  }
});

router.post(
  '/',
  [body('name').notEmpty().withMessage('Customer name is required')],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const { name, email, phone, address } = req.body;
      const customer = await prisma.customer.create({
        data: { name, email, phone, address },
      });
      res.status(201).json({ message: 'Customer created successfully', data: customer });
    } catch (error: any) {
      res.status(500).json({ message: 'Failed to create customer' });
    }
  }
);

router.put(
  '/:id',
  [body('name').optional().notEmpty().withMessage('Name cannot be empty')],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const customer = await prisma.customer.findUnique({ where: { id: req.params.id } });
      if (!customer) throw createError(404, 'Customer not found');

      const { name, email, phone, address, creditBalance, loyaltyPoints, isActive } = req.body;
      const updated = await prisma.customer.update({
        where: { id: req.params.id },
        data: {
          ...(name !== undefined && { name }),
          ...(email !== undefined && { email }),
          ...(phone !== undefined && { phone }),
          ...(address !== undefined && { address }),
          ...(creditBalance !== undefined && { creditBalance: parseFloat(creditBalance) }),
          ...(loyaltyPoints !== undefined && { loyaltyPoints: parseInt(loyaltyPoints) }),
          ...(isActive !== undefined && { isActive }),
        },
      });
      res.json({ message: 'Customer updated successfully', data: updated });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to update customer' });
    }
  }
);

router.delete('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const customer = await prisma.customer.findUnique({ where: { id: req.params.id } });
    if (!customer) throw createError(404, 'Customer not found');

    await prisma.customer.update({
      where: { id: req.params.id },
      data: { isActive: false },
    });
    res.json({ message: 'Customer deactivated successfully' });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to delete customer' });
  }
});

export default router;
