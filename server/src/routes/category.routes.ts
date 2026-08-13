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
    const categories = await prisma.category.findMany({
      include: {
        children: true,
        _count: { select: { products: true } },
      },
      where: { parentId: null },
      orderBy: { name: 'asc' },
    });

    res.json({ data: categories });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch categories' });
  }
});

router.get('/all', async (req: AuthRequest, res: Response) => {
  try {
    const categories = await prisma.category.findMany({
      include: {
        parent: { select: { id: true, name: true } },
        _count: { select: { products: true } },
      },
      orderBy: { name: 'asc' },
    });
    res.json({ data: categories });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch categories' });
  }
});

router.get('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const category = await prisma.category.findUnique({
      where: { id: req.params.id },
      include: {
        parent: true,
        children: { include: { _count: { select: { products: true } } } },
        products: { take: 10, orderBy: { name: 'asc' } },
        _count: { select: { products: true } },
      },
    });
    if (!category) throw createError(404, 'Category not found');
    res.json({ data: category });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to fetch category' });
  }
});

router.post(
  '/',
  [body('name').notEmpty().withMessage('Category name is required')],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const { name, description, parentId } = req.body;

      const existing = await prisma.category.findUnique({ where: { name } });
      if (existing) throw createError(409, 'Category name already exists');

      if (parentId) {
        const parent = await prisma.category.findUnique({ where: { id: parentId } });
        if (!parent) throw createError(404, 'Parent category not found');
      }

      const category = await prisma.category.create({
        data: { name, description, parentId },
      });

      res.status(201).json({ message: 'Category created successfully', data: category });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to create category' });
    }
  }
);

router.put(
  '/:id',
  [body('name').optional().notEmpty().withMessage('Name cannot be empty')],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const category = await prisma.category.findUnique({ where: { id: req.params.id } });
      if (!category) throw createError(404, 'Category not found');

      const { name, description, parentId } = req.body;

      if (name && name !== category.name) {
        const existing = await prisma.category.findUnique({ where: { name } });
        if (existing) throw createError(409, 'Category name already exists');
      }

      if (parentId === req.params.id) {
        throw createError(400, 'Category cannot be its own parent');
      }

      const updated = await prisma.category.update({
        where: { id: req.params.id },
        data: { name, description, parentId },
      });

      res.json({ message: 'Category updated successfully', data: updated });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to update category' });
    }
  }
);

router.delete('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const category = await prisma.category.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { products: true, children: true } } },
    });
    if (!category) throw createError(404, 'Category not found');

    if (category._count.products > 0) {
      throw createError(400, 'Cannot delete category with products. Move products first.');
    }
    if (category._count.children > 0) {
      throw createError(400, 'Cannot delete category with subcategories.');
    }

    await prisma.category.delete({ where: { id: req.params.id } });
    res.json({ message: 'Category deleted successfully' });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to delete category' });
  }
});

export default router;
