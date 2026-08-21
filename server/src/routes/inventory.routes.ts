import { Router, Response } from 'express';
import { body } from 'express-validator';
import prisma from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { validate } from '../middleware/validate';
import { createError } from '../middleware/errorHandler';
import { getPagination, getPaginationMeta, PaginationQuery } from '../utils/pagination';
import { EXPIRING_DAYS_THRESHOLD } from '../config/constants';
import { txn } from '../utils/txn';
import { realtimeHub } from '../realtime/hub';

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
    res.status(500).json({ message: 'Failed to fetch stock movements' });
  }
});

router.get('/summary', async (req: AuthRequest, res: Response) => {
  try {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const monthStart = new Date();
    monthStart.setDate(monthStart.getDate() - 30);
    monthStart.setHours(0, 0, 0, 0);

    const [productStats, todayMoves, fastMovingMonth, slowMovingMonth, fastMovingToday, slowMovingToday] =
      await Promise.all([
        prisma.product.findMany({
          where: { isActive: true, isArchived: false },
          select: { stockQuantity: true, costPrice: true, sellingPrice: true, minStockLevel: true },
        }),
        prisma.stockMovement.findMany({
          where: { createdAt: { gte: todayStart } },
          select: { quantity: true },
        }),
        prisma.$queryRaw`
          SELECT p."id", p."name", p."sku", p."unit", p."stockQuantity",
                 COALESCE(-SUM(m."quantity"), 0)::int AS "sold"
          FROM "Product" p
          LEFT JOIN "StockMovement" m ON m."productId" = p."id"
            AND m."type" = 'SALE' AND m."createdAt" >= ${monthStart}
          WHERE p."isActive" = true AND p."isArchived" = false
          GROUP BY p."id", p."name", p."sku", p."unit", p."stockQuantity"
          ORDER BY "sold" DESC
          LIMIT 10
        `,
        prisma.$queryRaw`
          SELECT p."id", p."name", p."sku", p."unit", p."stockQuantity",
                 COALESCE(-SUM(m."quantity"), 0)::int AS "sold"
          FROM "Product" p
          LEFT JOIN "StockMovement" m ON m."productId" = p."id"
            AND m."type" = 'SALE' AND m."createdAt" >= ${monthStart}
          WHERE p."isActive" = true AND p."isArchived" = false AND p."stockQuantity" > 0
          GROUP BY p."id", p."name", p."sku", p."unit", p."stockQuantity"
          ORDER BY "sold" ASC, p."stockQuantity" DESC
          LIMIT 10
        `,
        prisma.$queryRaw`
          SELECT p."id", p."name", p."sku", p."unit", p."stockQuantity",
                 COALESCE(-SUM(m."quantity"), 0)::int AS "sold"
          FROM "Product" p
          LEFT JOIN "StockMovement" m ON m."productId" = p."id"
            AND m."type" = 'SALE' AND m."createdAt" >= ${todayStart}
          WHERE p."isActive" = true AND p."isArchived" = false
          GROUP BY p."id", p."name", p."sku", p."unit", p."stockQuantity"
          ORDER BY "sold" DESC
          LIMIT 10
        `,
        prisma.$queryRaw`
          SELECT p."id", p."name", p."sku", p."unit", p."stockQuantity",
                 COALESCE(-SUM(m."quantity"), 0)::int AS "sold"
          FROM "Product" p
          LEFT JOIN "StockMovement" m ON m."productId" = p."id"
            AND m."type" = 'SALE' AND m."createdAt" >= ${todayStart}
          WHERE p."isActive" = true AND p."isArchived" = false AND p."stockQuantity" > 0
          GROUP BY p."id", p."name", p."sku", p."unit", p."stockQuantity"
          ORDER BY "sold" ASC, p."stockQuantity" DESC
          LIMIT 10
        `,
      ]);

    let totalStockQuantity = 0;
    let totalStockValue = 0;
    let totalStockValueSelling = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    for (const p of productStats) {
      totalStockQuantity += p.stockQuantity;
      totalStockValue += p.stockQuantity * p.costPrice;
      totalStockValueSelling += p.stockQuantity * p.sellingPrice;
      if (p.stockQuantity < p.minStockLevel) lowStockCount++;
      if (p.stockQuantity === 0) outOfStockCount++;
    }

    const todayAdded = todayMoves.filter((m) => m.quantity > 0).length;
    const todayRemoved = todayMoves.filter((m) => m.quantity < 0).length;

    res.json({
      data: {
        totalProducts: productStats.length,
        totalStockQuantity,
        totalStockValue: Math.round(totalStockValue * 100) / 100,
        totalStockValueSelling: Math.round(totalStockValueSelling * 100) / 100,
        lowStockCount,
        outOfStockCount,
        todayMovements: {
          total: todayMoves.length,
          added: todayAdded,
          removed: todayRemoved,
        },
        fastMoving: { month: fastMovingMonth, today: fastMovingToday },
        slowMoving: { month: slowMovingMonth, today: slowMovingToday },
      },
    });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch inventory summary' });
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

      // Atomic conditional adjustment: the database rejects negative stock instead of
      // a racy application-level check. Two concurrent adjustments on the same product
      // serialize on the row lock; each applies its own delta from the latest value.
      const result = await txn(async (tx) => {
        const updated: any[] = await tx.$queryRaw`
          UPDATE "Product" p
          SET "stockQuantity" = p."stockQuantity" + ${qty}, "updatedAt" = NOW()
          WHERE p."id" = ${productId}
            AND p."stockQuantity" + ${qty} >= 0
          RETURNING p."id", (p."stockQuantity" - ${qty})::int AS "prevQuantity", p."stockQuantity"::int AS "newQuantity"
        `;

        if (updated.length === 0) {
          const current = await tx.product.findUnique({
            where: { id: productId },
            select: { stockQuantity: true },
          });
          throw createError(
            400,
            `Adjustment would result in negative stock. Current: ${current?.stockQuantity ?? 0}, Adjustment: ${qty}`
          );
        }

        const movement = await tx.stockMovement.create({
          data: {
            productId,
            type,
            quantity: qty,
            prevQuantity: updated[0].prevQuantity,
            newQuantity: updated[0].newQuantity,
            reference: `ADJ-${Date.now()}`,
            notes: notes || `Stock adjustment: ${qty > 0 ? '+' : ''}${qty}`,
          },
        });

        return movement;
      });

      realtimeHub.broadcast({ type: 'inventory', productIds: [productId] });

      res.json({ message: 'Stock adjusted successfully', data: result });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to adjust stock' });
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

      // Atomic conditional decrement: cannot transfer more than the current stock,
      // decided by the database (not a racy pre-check).
      const result = await txn(async (tx) => {
        const updated: any[] = await tx.$queryRaw`
          UPDATE "Product" p
          SET "stockQuantity" = p."stockQuantity" - ${qty}, "updatedAt" = NOW()
          WHERE p."id" = ${productId}
            AND p."stockQuantity" >= ${qty}
          RETURNING p."id", (p."stockQuantity" + ${qty})::int AS "prevQuantity", p."stockQuantity"::int AS "newQuantity"
        `;

        if (updated.length === 0) {
          const current = await tx.product.findUnique({
            where: { id: productId },
            select: { stockQuantity: true },
          });
          throw createError(400, `Insufficient stock. Available: ${current?.stockQuantity ?? 0}`);
        }

        const outMovement = await tx.stockMovement.create({
          data: {
            productId,
            type: 'TRANSFER_OUT',
            quantity: -qty,
            prevQuantity: updated[0].prevQuantity,
            newQuantity: updated[0].newQuantity,
            reference: `TRF-${Date.now()}`,
            notes: `Transfer from ${fromLocation || 'default'} to ${toLocation || 'default'}: ${notes || ''}`,
          },
        });

        return outMovement;
      });

      realtimeHub.broadcast({ type: 'inventory', productIds: [productId] });

      res.json({ message: 'Transfer recorded', data: result });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to transfer stock' });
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
    res.status(500).json({ message: 'Failed to generate audit' });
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
    res.status(500).json({ message: 'Failed to fetch expiring products' });
  }
});

router.get('/damaged', async (req: AuthRequest, res: Response) => {
  try {
    const { page, limit, skip, orderBy } = getPagination(req.query as PaginationQuery, 'createdAt');
    const { search } = req.query;
    const where: any = { type: 'DAMAGED' };
    if (search) {
      const q = String(search).toLowerCase();
      where.product = {
        is: {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { sku: { contains: q, mode: 'insensitive' } },
            { barcode: { contains: q, mode: 'insensitive' } },
          ],
        },
      };
    }

    const [movements, all] = await Promise.all([
      prisma.stockMovement.findMany({
        where,
        include: {
          product: { select: { id: true, name: true, sku: true, barcode: true, unit: true, costPrice: true } },
        },
        orderBy,
        skip,
        take: limit,
      }),
      prisma.stockMovement.findMany({
        where,
        select: { quantity: true, product: { select: { costPrice: true } } },
      }),
    ]);

    const totalQuantity = all.reduce((sum, m) => sum + Math.abs(m.quantity), 0);
    const totalCost = all.reduce((sum, m) => sum + Math.abs(m.quantity) * (m.product?.costPrice || 0), 0);

    res.json({
      data: {
        movements,
        summary: {
          totalRecords: all.length,
          totalQuantity,
          totalCost: Math.round(totalCost * 100) / 100,
        },
      },
      pagination: getPaginationMeta(all.length, page, limit),
    });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch damaged products' });
  }
});

router.put(
  '/damaged/:id',
  authorize('ADMIN', 'STORE_MANAGER'),
  [body('quantity').isInt({ min: 1 }).withMessage('Quantity must be a positive number')],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const movement = await prisma.stockMovement.findUnique({ where: { id: req.params.id } });
      if (!movement) throw createError(404, 'Damaged record not found');
      if (movement.type !== 'DAMAGED') throw createError(400, 'Only damaged records can be edited here');

      const newQty = -Math.abs(parseInt(req.body.quantity));
      const product = await prisma.product.findUnique({ where: { id: movement.productId } });
      if (!product) throw createError(404, 'Product not found');

      const delta = newQty - movement.quantity;

      // Atomic conditional update: the delta is applied to the current stock, never
      // to a stale snapshot, and cannot push stock below zero.
      const result = await txn(async (tx) => {
        const updated: any[] = await tx.$queryRaw`
          UPDATE "Product" p
          SET "stockQuantity" = p."stockQuantity" + ${delta}, "updatedAt" = NOW()
          WHERE p."id" = ${movement.productId}
            AND p."stockQuantity" + ${delta} >= 0
          RETURNING p."id", (p."stockQuantity" - ${delta})::int AS "prevQuantity", p."stockQuantity"::int AS "newQuantity"
        `;

        if (updated.length === 0) {
          const current = await tx.product.findUnique({
            where: { id: movement.productId },
            select: { stockQuantity: true },
          });
          throw createError(400, `Adjustment would result in negative stock. Current: ${current?.stockQuantity ?? 0}`);
        }

        return tx.stockMovement.update({
          where: { id: movement.id },
          data: {
            quantity: newQty,
            prevQuantity: updated[0].prevQuantity,
            newQuantity: updated[0].newQuantity,
            notes: req.body.notes ?? movement.notes,
          },
        });
      });

      realtimeHub.broadcast({ type: 'inventory', productIds: [movement.productId] });

      res.json({ message: 'Damaged record updated', data: result });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to update damaged record' });
    }
  }
);

router.delete('/damaged/:id', authorize('ADMIN', 'STORE_MANAGER'), async (req: AuthRequest, res: Response) => {
  try {
    const movement = await prisma.stockMovement.findUnique({ where: { id: req.params.id } });
    if (!movement) throw createError(404, 'Damaged record not found');
    if (movement.type !== 'DAMAGED') throw createError(400, 'Only damaged records can be deleted here');

    const product = await prisma.product.findUnique({ where: { id: movement.productId } });
    if (!product) throw createError(404, 'Product not found');

    const restoreQty = -movement.quantity; // movement.quantity is negative -> positive restore

    const result = await txn(async (tx) => {
      const updated: any[] = await tx.$queryRaw`
        UPDATE "Product" p
        SET "stockQuantity" = p."stockQuantity" + ${restoreQty}, "updatedAt" = NOW()
        WHERE p."id" = ${movement.productId}
        RETURNING p."id", (p."stockQuantity" - ${restoreQty})::int AS "prevQuantity", p."stockQuantity"::int AS "newQuantity"
      `;
      await tx.stockMovement.delete({ where: { id: movement.id } });
      return { id: movement.id, prevQuantity: updated[0]?.prevQuantity ?? null, newQuantity: updated[0]?.newQuantity ?? null };
    });

    realtimeHub.broadcast({ type: 'inventory', productIds: [movement.productId] });

    res.json({ message: 'Damaged record deleted and stock restored', data: result });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to delete damaged record' });
  }
});

export default router;
