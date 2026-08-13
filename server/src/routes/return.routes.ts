import { Router, Response } from 'express';
import { body } from 'express-validator';
import prisma from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { createError } from '../middleware/errorHandler';
import { getPagination, getPaginationMeta, PaginationQuery } from '../utils/pagination';
import { withUniqueRetry } from '../utils/retry';
import { txn } from '../utils/txn';
import { realtimeHub } from '../realtime/hub';

const router = Router();
router.use(authenticate);

const REFUND_METHODS = ['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_PAYMENT', 'CREDIT'];
const DAMAGE_REASONS = ['DAMAGED', 'EXPIRED', 'DEFECTIVE'];

function enrichSale(sale: any) {
  const returnedByProduct: Record<string, number> = {};
  for (const ret of sale.returns || []) {
    for (const ri of ret.items || []) {
      returnedByProduct[ri.productId] = (returnedByProduct[ri.productId] || 0) + ri.quantity;
    }
  }
  const items = sale.items.map((si: any) => {
    const alreadyReturned = si.returnedQty ?? (returnedByProduct[si.productId] || 0);
    return {
      ...si,
      alreadyReturned,
      availableToReturn: Math.max(0, si.quantity - alreadyReturned),
    };
  });
  return { ...sale, items };
}

// Search original sales by receipt/invoice number, barcode, customer name or date
router.get('/search', async (req: AuthRequest, res: Response) => {
  try {
    const { invoice, barcode, customer, dateFrom, dateTo } = req.query;
    const where: any = {
      status: { in: ['COMPLETED', 'PARTIALLY_RETURNED', 'RETURNED'] },
    };

    if (invoice) {
      where.invoiceNumber = { contains: String(invoice).trim(), mode: 'insensitive' };
    }
    if (barcode) {
      where.items = { some: { product: { barcode: String(barcode).trim() } } };
    }
    if (customer) {
      where.customer = { is: { name: { contains: String(customer).trim(), mode: 'insensitive' } } };
    }
    if (dateFrom || dateTo) {
      where.createdAt = {};
      if (dateFrom) where.createdAt.gte = new Date(String(dateFrom) + 'T00:00:00.000Z');
      if (dateTo) where.createdAt.lte = new Date(String(dateTo) + 'T23:59:59.999Z');
    }

    if (!invoice && !barcode && !customer && !dateFrom && !dateTo) {
      return res.json({ data: [] });
    }

    const sales = await prisma.sale.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        user: { select: { id: true, firstName: true, lastName: true } },
        items: {
          include: { product: { select: { id: true, name: true, sku: true, barcode: true, unit: true } } },
        },
        returns: { include: { items: true } },
      },
    });

    res.json({ data: sales.map(enrichSale) });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to search sales' });
  }
});

// List returns (history)
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const { page, limit, skip, orderBy } = getPagination(req.query as PaginationQuery, 'createdAt');
    const [returns, total] = await Promise.all([
      prisma.return.findMany({
        include: {
          sale: { select: { id: true, invoiceNumber: true, totalAmount: true } },
          user: { select: { id: true, firstName: true, lastName: true } },
          items: { include: { product: { select: { id: true, name: true } } } },
        },
        orderBy,
        skip,
        take: limit,
      }),
      prisma.return.count(),
    ]);

    res.json({ data: returns, pagination: getPaginationMeta(total, page, limit) });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to fetch returns' });
  }
});

// Return detail (for receipt)
router.get('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const ret = await prisma.return.findUnique({
      where: { id: req.params.id },
      include: {
        sale: {
          include: {
            customer: { select: { id: true, name: true, phone: true } },
          },
        },
        user: { select: { id: true, firstName: true, lastName: true } },
        items: { include: { product: { select: { id: true, name: true, sku: true, barcode: true, unit: true } } } },
      },
    });
    if (!ret) throw createError(404, 'Return not found');
    res.json({ data: ret });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to fetch return' });
  }
});

// Create a return (linked to an original sale, or manual for ADMIN)
router.post(
  '/',
  [
    body('items').isArray({ min: 1 }).withMessage('At least one item is required'),
    body('refundMethod').optional().isIn(REFUND_METHODS).withMessage('Invalid refund method'),
    body('saleId').optional().isString(),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const { saleId, items, refundMethod = 'CASH', notes } = req.body;
      const isManual = !saleId;

      if (isManual && req.user!.role !== 'ADMIN') {
        throw createError(403, 'Only administrators can process returns without a receipt');
      }

      // Fast-fail read for existence/status validation and price snapshot. The
      // authoritative, race-free availability check happens atomically inside the
      // transaction via a conditional UPDATE on each SaleItem's returnedQty.
      let sale: any = null;
      if (saleId) {
        sale = await prisma.sale.findUnique({
          where: { id: saleId },
          include: {
            items: { include: { product: { select: { id: true, name: true } } } },
          },
        });
        if (!sale) throw createError(404, 'Sale not found');
        if (sale.status === 'RETURNED') throw createError(400, 'This sale has already been fully returned');
        if (sale.status !== 'COMPLETED' && sale.status !== 'PARTIALLY_RETURNED') {
          throw createError(400, 'Can only return completed sales');
        }
      }

      let totalRefund = 0;
      let thisReturnQty = 0;
      const returnItemsData: any[] = [];
      const stockMoves: { productId: string; quantity: number; restock: boolean }[] = [];
      const guardRows: { id: string; qty: number }[] = [];

      for (const item of items) {
        const qty = parseInt(item.quantity);
        if (!Number.isInteger(qty) || qty <= 0) {
          throw createError(400, 'Return quantity must be a positive whole number');
        }

        const reason = item.reason || null;
        const restock = item.restock !== false;

        let originalPrice: number;
        let sellingPrice: number;

        if (sale) {
          const saleItem = sale.items.find((si: any) => si.productId === item.productId);
          if (!saleItem) throw createError(404, 'Product not found in the original sale');

          const available = saleItem.quantity - (saleItem.returnedQty ?? 0);
          if (qty > available) {
            throw createError(
              400,
              `Cannot return more than the available quantity for ${saleItem.product?.name || 'this product'}. Available: ${available}`
            );
          }
          guardRows.push({ id: saleItem.id, qty });
          originalPrice = saleItem.originalUnitPrice > 0 ? saleItem.originalUnitPrice : saleItem.unitPrice;
          sellingPrice = saleItem.finalUnitPrice > 0 ? saleItem.finalUnitPrice : saleItem.unitPrice;
        } else {
          const product = await prisma.product.findUnique({ where: { id: item.productId } });
          if (!product) throw createError(404, 'Product not found');
          originalPrice = product.sellingPrice;
          sellingPrice = product.sellingPrice;
        }

        const discountPerUnit = Math.max(0, originalPrice - sellingPrice);
        const refundAmount = Math.round(sellingPrice * qty * 100) / 100;
        totalRefund = Math.round((totalRefund + refundAmount) * 100) / 100;
        thisReturnQty += qty;

        returnItemsData.push({
          productId: item.productId,
          quantity: qty,
          unitPrice: sellingPrice,
          originalPrice: Math.round(originalPrice * 100) / 100,
          discountPerUnit: Math.round(discountPerUnit * 100) / 100,
          totalDiscount: Math.round(discountPerUnit * qty * 100) / 100,
          refundAmount,
          totalAmount: refundAmount,
          reason,
          restock,
        });

        stockMoves.push({ productId: item.productId, quantity: qty, restock });
      }

      const result = await withUniqueRetry(async () => {
        // Computed before the transaction but inside the retry so a P2002 collision on
        // the return number is retried with a fresh count.
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        const returnsToday = await prisma.return.count({ where: { createdAt: { gte: todayStart } } });
        const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const returnNumber = `RET-${datePart}-${String(returnsToday + 1).padStart(4, '0')}`;

        return txn(async (tx) => {
          // ==== CONCURRENCY GUARD ====
          // Simultaneous returns on the same sale serialize on the SaleItem row lock.
          // The conditional UPDATE only applies while returnedQty + qty <= quantity, so a
          // concurrent return that already consumed the available quantity matches zero
          // rows and is rejected below with an accurate availability message.
          if (saleId && guardRows.length) {
            const guarded: any[] = await tx.$queryRaw`
              UPDATE "SaleItem" si
              SET "returnedQty" = si."returnedQty" + s.qty
              FROM (SELECT * FROM jsonb_to_recordset(${JSON.stringify(guardRows)}::jsonb) AS s(id text, qty int)) s
              WHERE si.id = s.id AND si."returnedQty" + s.qty <= si.quantity
              RETURNING si."id"
            `;

            if (guarded.length !== guardRows.length) {
              const updatedIds = new Set(guarded.map((g: any) => g.id));
              const failed = guardRows.filter((g) => !updatedIds.has(g.id));
              const fresh = await tx.saleItem.findMany({
                where: { id: { in: failed.map((g) => g.id) } },
                include: { product: { select: { name: true } } },
              });
              const byId = new Map(fresh.map((f) => [f.id, f]));
              for (const g of failed) {
                const f = byId.get(g.id);
                const available = f ? f.quantity - f.returnedQty : 0;
                throw createError(
                  400,
                  `Cannot return more than the available quantity for ${f?.product?.name || 'this product'}. Available: ${available}`
                );
              }
              throw createError(400, 'Return quantity exceeds available quantity');
            }
          }

          // Restock returned quantities in a single atomic statement with audit trail.
          const restockRows = stockMoves.filter((m) => m.restock).map((m) => ({ id: m.productId, qty: m.quantity }));
          const prevNew = new Map<string, { prevQuantity: number | null; newQuantity: number | null }>();
          if (restockRows.length) {
            const updated: any[] = await tx.$queryRaw`
              UPDATE "Product" p
              SET "stockQuantity" = p."stockQuantity" + s.qty, "updatedAt" = NOW()
              FROM (SELECT * FROM jsonb_to_recordset(${JSON.stringify(restockRows)}::jsonb) AS s(id text, qty int)) s
              WHERE p."id" = s.id
              RETURNING p."id", (p."stockQuantity" - s.qty)::int AS "prevQuantity", p."stockQuantity"::int AS "newQuantity"
            `;
            for (const u of updated) {
              prevNew.set(u.id, { prevQuantity: u.prevQuantity ?? null, newQuantity: u.newQuantity ?? null });
            }
          }

          const movements: any[] = stockMoves.map((m) =>
            m.restock
              ? {
                  productId: m.productId,
                  type: 'RETURN',
                  quantity: m.quantity,
                  prevQuantity: prevNew.get(m.productId)?.prevQuantity ?? null,
                  newQuantity: prevNew.get(m.productId)?.newQuantity ?? null,
                  reference: returnNumber,
                  notes: `Return ${returnNumber}`,
                }
              : {
                  productId: m.productId,
                  type: 'DAMAGED',
                  quantity: -m.quantity,
                  reference: returnNumber,
                  notes: `Damaged return ${returnNumber}`,
                }
          );
          if (movements.length) {
            await tx.stockMovement.createMany({ data: movements });
          }

          const returnRecord = await tx.return.create({
            data: {
              returnNumber,
              saleId: sale ? sale.id : null,
              userId: req.user!.id,
              reason: notes || null,
              refundMethod: refundMethod as any,
              totalAmount: totalRefund,
              status: 'COMPLETED',
              isManual,
              notes: notes || null,
              items: { create: returnItemsData },
            },
            include: {
              items: { include: { product: { select: { id: true, name: true, sku: true, barcode: true, unit: true } } } },
            },
          });

          if (sale) {
            // The UPDATE on "Sale" row-locks it, so concurrent returns on the same sale
            // serialize here; status is re-derived from committed returnedQty sums.
            await tx.$queryRaw`
              UPDATE "Sale" s
              SET "status" = CASE
                    WHEN (SELECT COALESCE(SUM(si."returnedQty"), 0) FROM "SaleItem" si WHERE si."saleId" = s."id")
                         >= (SELECT COALESCE(SUM(si.quantity), 0) FROM "SaleItem" si WHERE si."saleId" = s."id")
                    THEN 'RETURNED'::"OrderStatus" ELSE 'PARTIALLY_RETURNED'::"OrderStatus" END,
                  "paymentStatus" = CASE
                    WHEN (SELECT COALESCE(SUM(si."returnedQty"), 0) FROM "SaleItem" si WHERE si."saleId" = s."id")
                         >= (SELECT COALESCE(SUM(si.quantity), 0) FROM "SaleItem" si WHERE si."saleId" = s."id")
                    THEN 'REFUNDED'::"PaymentStatus" ELSE 'PARTIALLY_PAID'::"PaymentStatus" END,
                  "updatedAt" = NOW()
              WHERE s."id" = ${sale.id}
            `;
          }

          await tx.activityLog.create({
            data: {
              userId: req.user!.id,
              action: isManual ? 'MANUAL_RETURN' : 'RETURN',
              entity: 'Return',
              entityId: returnRecord.id,
              details: `Processed ${isManual ? 'manual ' : ''}return ${returnNumber} for ${formatMoney(totalRefund)}`,
            },
          });

          return returnRecord;
        });
      });

      const productIds = items.map((i: any) => i.productId);
      realtimeHub.broadcast({ type: 'return', saleId: saleId || null, productIds });

      res.status(201).json({ message: 'Return processed successfully', data: result });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to process return' });
    }
  }
);

function formatMoney(n: number) {
  return new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR', maximumFractionDigits: 2 }).format(n);
}

export default router;
