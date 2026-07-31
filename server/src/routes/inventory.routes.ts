import { Router, Response } from 'express';
import { body } from 'express-validator';
import prisma from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { validate } from '../middleware/validate';
import { createError } from '../middleware/errorHandler';
import { getPagination, getPaginationMeta, PaginationQuery } from '../utils/pagination';
import { EXPIRING_DAYS_THRESHOLD } from '../config/constants';

const router = Router();
router.use(authenticate);

router.get('/movements', async (req: AuthRequest, res: Response) => {
  try {
    const { page, limit, skip, orderBy } = getPagination(req.query as PaginationQuery, 'createdAt');
    const { productId, type, dateFrom, dateTo } = req.query;

    const where: any = {};
    if (productId) where.productId = productId as string;
    if (type) where.type = type;
    if (dateFrom || dateTo) {
      where.createdAt = {};
      if (dateFrom) where.createdAt.gte = new Date(dateFrom as string);
      if (dateTo) {
        const end = new Date(dateTo as string);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    const [movements, total] = await Promise.all([
      prisma.stockMovement.findMany({
        where,
        include: { product: { select: { id: true, name: true, sku: true, barcode: true } } },
        skip, take: limit, orderBy,
      }),
      prisma.stockMovement.count({ where }),
    ]);

    res.json({ data: movements, pagination: getPaginationMeta(total, page, limit) });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch stock movements', error: error.message });
  }
});

router.post(
  '/adjust',
  authorize('ADMIN', 'STORE_MANAGER'),
  [
    body('productId').notEmpty().withMessage('Product ID is required'),
    body('quantity').isInt().withMessage('Quantity is required (positive to add, negative to subtract)'),
    body('type').isIn(['ADJUSTMENT', 'DAMAGED', 'EXPIRED', 'MANUAL']).withMessage('Valid adjustment type required'),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const { productId, quantity, type, notes } = req.body;
      const qty = parseInt(quantity);

      const product = await prisma.product.findUnique({ where: { id: productId } });
      if (!product) throw createError(404, 'Product not found');

      const newStock = product.stockQuantity + qty;
      if (newStock < 0) {
        throw createError(400, `Adjustment would result in negative stock. Current: ${product.stockQuantity}, Adjustment: ${qty}`);
      }

      const result = await prisma.$transaction(async (tx) => {
        await tx.product.update({
          where: { id: productId },
          data: { stockQuantity: newStock },
        });

        const movement = await tx.stockMovement.create({
          data: {
            productId,
            type,
            quantity: qty,
            reference: `ADJ-${Date.now()}`,
            notes: notes || `Stock adjustment: ${qty > 0 ? '+' : ''}${qty}`,
          },
        });

        return movement;
      });

      res.json({ message: 'Stock adjusted successfully', data: result });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to adjust stock', error: error.message });
    }
  }
);

router.post(
  '/transfer',
  authorize('ADMIN', 'STORE_MANAGER'),
  [
    body('productId').notEmpty().withMessage('Product ID is required'),
    body('quantity').isInt({ min: 1 }).withMessage('Transfer quantity must be positive'),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const { productId, quantity, fromLocation, toLocation, notes } = req.body;
      const qty = parseInt(quantity);

      const product = await prisma.product.findUnique({ where: { id: productId } });
      if (!product) throw createError(404, 'Product not found');
      if (product.stockQuantity < qty) {
        throw createError(400, `Insufficient stock. Available: ${product.stockQuantity}`);
      }

      const result = await prisma.$transaction(async (tx) => {
        await tx.product.update({
          where: { id: productId },
          data: { stockQuantity: { decrement: qty } },
        });

        const outMovement = await tx.stockMovement.create({
          data: {
            productId,
            type: 'TRANSFER_OUT',
            quantity: -qty,
            reference: `TRF-${Date.now()}`,
            notes: `Transfer from ${fromLocation || 'default'} to ${toLocation || 'default'}: ${notes || ''}`,
          },
        });

        return outMovement;
      });

      res.json({ message: 'Transfer recorded', data: result });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to transfer stock', error: error.message });
    }
  }
);

router.get('/audit', authorize('ADMIN', 'STORE_MANAGER'), async (req: AuthRequest, res: Response) => {
  try {
    const products = await prisma.product.findMany({
      where: { isActive: true, isArchived: false },
      include: {
        category: { select: { id: true, name: true } },
        brand: { select: { id: true, name: true } },
        stockMovements: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { name: 'asc' },
    });

    const audit = products.map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      barcode: p.barcode,
      stockQuantity: p.stockQuantity,
      costPrice: p.costPrice,
      stockValue: p.costPrice * p.stockQuantity,
      category: p.category?.name,
      brand: p.brand?.name,
      lastMovement: p.stockMovements[0] || null,
    }));

    const totalStockValue = audit.reduce((sum, item) => sum + item.stockValue, 0);

    res.json({
      data: {
        products: audit,
        summary: {
          totalProducts: audit.length,
          totalStockValue,
          lowStockCount: products.filter((p) => p.stockQuantity <= p.minStockLevel).length,
        },
      },
    });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to generate audit', error: error.message });
  }
});

router.get('/expiring', async (req: AuthRequest, res: Response) => {
  try {
    const threshold = new Date();
    threshold.setDate(threshold.getDate() + EXPIRING_DAYS_THRESHOLD);

    const products = await prisma.product.findMany({
      where: {
        isActive: true,
        isArchived: false,
        expiryDate: { not: null, lte: threshold },
      },
      include: {
        category: { select: { id: true, name: true } },
      },
      orderBy: { expiryDate: 'asc' },
    });

    res.json({ data: products });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch expiring products', error: error.message });
  }
});

export default router;
