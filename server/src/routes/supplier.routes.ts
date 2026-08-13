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
      where.OR = buildSearchWhere(search as string, ['name', 'contactPerson', 'email', 'phone']).OR;
    }

    const [suppliers, total] = await Promise.all([
      prisma.supplier.findMany({
        where,
        include: { _count: { select: { purchaseOrders: true, products: true } } },
        skip, take: limit, orderBy,
      }),
      prisma.supplier.count({ where }),
    ]);

    res.json({ data: suppliers, pagination: getPaginationMeta(total, page, limit) });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch suppliers' });
  }
});

router.get('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const supplier = await prisma.supplier.findUnique({
      where: { id: req.params.id },
      include: {
        purchaseOrders: {
          take: 10,
          orderBy: { createdAt: 'desc' },
          include: { items: true },
        },
        payments: {
          take: 10,
          orderBy: { createdAt: 'desc' },
        },
        products: { take: 20, orderBy: { name: 'asc' } },
        _count: { select: { purchaseOrders: true, products: true } },
      },
    });
    if (!supplier) throw createError(404, 'Supplier not found');
    res.json({ data: supplier });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to fetch supplier' });
  }
});

router.post(
  '/',
  [body('name').notEmpty().withMessage('Supplier name is required')],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const { name, contactPerson, email, phone, address, paymentTerms, notes } = req.body;
      const supplier = await prisma.supplier.create({
        data: { name, contactPerson, email, phone, address, paymentTerms, notes },
      });
      res.status(201).json({ message: 'Supplier created successfully', data: supplier });
    } catch (error: any) {
      res.status(500).json({ message: 'Failed to create supplier' });
    }
  }
);

router.put(
  '/:id',
  [body('name').optional().notEmpty().withMessage('Name cannot be empty')],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const supplier = await prisma.supplier.findUnique({ where: { id: req.params.id } });
      if (!supplier) throw createError(404, 'Supplier not found');

      const { name, contactPerson, email, phone, address, paymentTerms, notes, isActive } = req.body;
      const updated = await prisma.supplier.update({
        where: { id: req.params.id },
        data: {
          ...(name !== undefined && { name }),
          ...(contactPerson !== undefined && { contactPerson }),
          ...(email !== undefined && { email }),
          ...(phone !== undefined && { phone }),
          ...(address !== undefined && { address }),
          ...(paymentTerms !== undefined && { paymentTerms }),
          ...(notes !== undefined && { notes }),
          ...(isActive !== undefined && { isActive }),
        },
      });
      res.json({ message: 'Supplier updated successfully', data: updated });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to update supplier' });
    }
  }
);

router.delete('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const supplier = await prisma.supplier.findUnique({ where: { id: req.params.id } });
    if (!supplier) throw createError(404, 'Supplier not found');

    await prisma.supplier.update({
      where: { id: req.params.id },
      data: { isActive: false },
    });
    res.json({ message: 'Supplier deactivated successfully' });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to delete supplier' });
  }
});

export default router;
