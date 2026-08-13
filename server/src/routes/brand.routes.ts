import { Router, Response } from 'express';
import { body } from 'express-validator';
import prisma from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { validate } from '../middleware/validate';
import { createError } from '../middleware/errorHandler';

const router = Router();
router.use(authenticate);
// Read-only for CASHIER; all mutations require a privileged role.
router.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'OPTIONS') return authorize('ADMIN', 'STORE_MANAGER')(req, res, next);
  return next();
});

router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const brands = await prisma.brand.findMany({
      include: { _count: { select: { products: true } } },
      orderBy: { name: 'asc' },
    });
    res.json({ data: brands });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch brands' });
  }
});

router.get('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const brand = await prisma.brand.findUnique({
      where: { id: req.params.id },
      include: {
        products: { take: 20, orderBy: { name: 'asc' } },
        _count: { select: { products: true } },
      },
    });
    if (!brand) throw createError(404, 'Brand not found');
    res.json({ data: brand });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to fetch brand' });
  }
});

router.post(
  '/',
  [body('name').notEmpty().withMessage('Brand name is required')],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const { name, logo } = req.body;
      const existing = await prisma.brand.findUnique({ where: { name } });
      if (existing) throw createError(409, 'Brand name already exists');

      const brand = await prisma.brand.create({ data: { name, logo } });
      res.status(201).json({ message: 'Brand created successfully', data: brand });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to create brand' });
    }
  }
);

router.put(
  '/:id',
  [body('name').optional().notEmpty().withMessage('Name cannot be empty')],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const brand = await prisma.brand.findUnique({ where: { id: req.params.id } });
      if (!brand) throw createError(404, 'Brand not found');

      const { name, logo } = req.body;
      if (name && name !== brand.name) {
        const existing = await prisma.brand.findUnique({ where: { name } });
        if (existing) throw createError(409, 'Brand name already exists');
      }

      const updated = await prisma.brand.update({
        where: { id: req.params.id },
        data: { name, logo },
      });
      res.json({ message: 'Brand updated successfully', data: updated });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to update brand' });
    }
  }
);

router.delete('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const brand = await prisma.brand.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { products: true } } },
    });
    if (!brand) throw createError(404, 'Brand not found');
    if (brand._count.products > 0) {
      throw createError(400, 'Cannot delete brand with products');
    }

    await prisma.brand.delete({ where: { id: req.params.id } });
    res.json({ message: 'Brand deleted successfully' });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to delete brand' });
  }
});

export default router;
