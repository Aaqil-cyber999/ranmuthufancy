import { Router, Response } from 'express';
import { body } from 'express-validator';
import prisma from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { validate } from '../middleware/validate';
import { createError } from '../middleware/errorHandler';
import { getPagination, getPaginationMeta, PaginationQuery } from '../utils/pagination';
import { generateOrderNumber } from '../utils/invoice';
import { txn } from '../utils/txn';
import { realtimeHub } from '../realtime/hub';

const router = Router();
router.use(authenticate);
// Purchase orders are a privileged financial workflow — never allow CASHIER to create/alter them.
router.use(authorize('ADMIN', 'STORE_MANAGER'));

router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const { page, limit, skip, orderBy } = getPagination(req.query as PaginationQuery, 'createdAt');
    const { status, supplierId, dateFrom, dateTo } = req.query;

    const where: any = {};
    if (status) where.status = status;
    if (supplierId) where.supplierId = supplierId;
    if (dateFrom || dateTo) {
      where.createdAt = {};
      if (dateFrom) where.createdAt.gte = new Date(dateFrom as string);
      if (dateTo) {
        const end = new Date(dateTo as string);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    const [orders, total] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where,
        include: {
          supplier: { select: { id: true, name: true } },
          items: { include: { product: { select: { id: true, name: true, sku: true } } } },
          payments: true,
          _count: { select: { items: true } },
        },
        skip, take: limit, orderBy,
      }),
      prisma.purchaseOrder.count({ where }),
    ]);

    res.json({ data: orders, pagination: getPaginationMeta(total, page, limit) });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch purchase orders' });
  }
});

router.get('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const order = await prisma.purchaseOrder.findUnique({
      where: { id: req.params.id },
      include: {
        supplier: true,
        items: { include: { product: { select: { id: true, name: true, sku: true } } } },
        payments: true,
      },
    });
    if (!order) throw createError(404, 'Purchase order not found');
    res.json({ data: order });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to fetch purchase order' });
  }
});

router.post(
  '/',
  [
    body('supplierId').notEmpty().withMessage('Supplier is required'),
    body('items').isArray({ min: 1 }).withMessage('At least one item is required'),
    body('items.*.productId').notEmpty().withMessage('Product ID is required'),
    body('items.*.quantity').isInt({ min: 1 }).withMessage('Quantity must be at least 1'),
    body('items.*.unitCost').isFloat({ min: 0 }).withMessage('Unit cost must be positive'),
    body('totalAmount').isFloat({ min: 0 }).withMessage('Total amount is required'),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const { supplierId, items, subtotal, discountAmount, totalAmount, expectedDate, notes, invoiceNumber } = req.body;

      const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } });
      if (!supplier) throw createError(404, 'Supplier not found');

      const orderNumber = await generateOrderNumber();

      const order = await prisma.purchaseOrder.create({
        data: {
          orderNumber,
          supplierId,
          subtotal: subtotal || totalAmount,
          discountAmount: discountAmount || 0,
          totalAmount,
          status: 'DRAFT',
          expectedDate: expectedDate ? new Date(expectedDate) : null,
          notes,
          invoiceNumber,
          items: {
            create: items.map((item: any) => ({
              productId: item.productId,
              quantity: item.quantity,
              unitCost: parseFloat(item.unitCost),
              discount: item.discount ? parseFloat(item.discount) : 0,
              totalAmount: parseFloat(item.unitCost) * item.quantity,
            })),
          },
        },
        include: {
          supplier: { select: { id: true, name: true } },
          items: { include: { product: { select: { id: true, name: true, sku: true } } } },
        },
      });

      await prisma.activityLog.create({
        data: {
          userId: req.user!.id,
          action: 'CREATE',
          entity: 'PurchaseOrder',
          entityId: order.id,
          details: `Created purchase order ${orderNumber} - Total: ${totalAmount}`,
        },
      });

      res.status(201).json({ message: 'Purchase order created', data: order });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to create purchase order' });
    }
  }
);

router.put('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const order = await prisma.purchaseOrder.findUnique({ where: { id: req.params.id } });
    if (!order) throw createError(404, 'Purchase order not found');
    if (order.status === 'RECEIVED' || order.status === 'CANCELLED') {
      throw createError(400, `Cannot update ${order.status} purchase order`);
    }

    const { expectedDate, notes, invoiceNumber, status } = req.body;
    const updated = await prisma.purchaseOrder.update({
      where: { id: req.params.id },
      data: {
        ...(expectedDate !== undefined && { expectedDate: expectedDate ? new Date(expectedDate) : null }),
        ...(notes !== undefined && { notes }),
        ...(invoiceNumber !== undefined && { invoiceNumber }),
        ...(status !== undefined && { status }),
      },
      include: {
        supplier: { select: { id: true, name: true } },
        items: { include: { product: { select: { id: true, name: true, sku: true } } } },
      },
    });

    res.json({ message: 'Purchase order updated', data: updated });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to update purchase order' });
  }
});

router.put('/:id/receive', async (req: AuthRequest, res: Response) => {
  try {
    const order = await prisma.purchaseOrder.findUnique({
      where: { id: req.params.id },
      include: { items: true },
    });
    if (!order) throw createError(404, 'Purchase order not found');
    if (order.status === 'CANCELLED') throw createError(400, 'Cannot receive cancelled order');

    const { receivedItems } = req.body;

    const result = await txn(async (tx) => {
      // ==== CONCURRENCY GUARD ====
      // Lock the purchase order so concurrent partial receives on the same order
      // serialize, then re-read its items fresh to compute remaining quantities.
      await tx.$queryRaw`SELECT id FROM "PurchaseOrder" WHERE id = ${order.id} FOR UPDATE`;
      const freshOrder = await tx.purchaseOrder.findUnique({
        where: { id: order.id },
        include: { items: true },
      });
      if (!freshOrder) throw createError(404, 'Purchase order not found');
      if (freshOrder.status === 'CANCELLED') throw createError(400, 'Cannot receive cancelled order');

      for (const item of freshOrder.items) {
        const requested = receivedItems
          ? receivedItems.find((ri: any) => ri.productId === item.productId)?.quantity
          : undefined;
        const remaining = item.quantity - item.receivedQty;
        const receivedQty = requested !== undefined && requested !== '' ? Math.min(parseInt(requested) || 0, remaining) : remaining;

        if (receivedQty <= 0) continue;

        // Atomic increment with audit trail (previous -> resulting quantity).
        const updated: any[] = await tx.$queryRaw`
          UPDATE "Product" p
          SET "stockQuantity" = p."stockQuantity" + ${receivedQty}, "updatedAt" = NOW()
          WHERE p."id" = ${item.productId}
          RETURNING p."id", (p."stockQuantity" - ${receivedQty})::int AS "prevQuantity", p."stockQuantity"::int AS "newQuantity"
        `;

        // Update received qty on purchase item
        await tx.purchaseItem.update({
          where: { id: item.id },
          data: { receivedQty: { increment: receivedQty } },
        });

        // Stock movement
        await tx.stockMovement.create({
          data: {
            productId: item.productId,
            type: 'PURCHASE',
            quantity: receivedQty,
            prevQuantity: updated[0]?.prevQuantity ?? null,
            newQuantity: updated[0]?.newQuantity ?? null,
            reference: order.orderNumber,
            notes: `Purchase order received - ${order.orderNumber}`,
          },
        });
      }

      // Determine new status
      const updatedOrder = await tx.purchaseOrder.findUnique({
        where: { id: order.id },
        include: { items: true },
      });

      const allReceived = updatedOrder!.items.every((i) => i.receivedQty >= i.quantity);
      const newStatus = allReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED';

      const updated = await tx.purchaseOrder.update({
        where: { id: order.id },
        data: {
          status: newStatus as any,
          receivedDate: allReceived ? new Date() : null,
        },
        include: {
          items: { include: { product: { select: { id: true, name: true } } } },
          supplier: { select: { id: true, name: true } },
        },
      });

      return updated;
    });

    realtimeHub.broadcast({
      type: 'inventory',
      productIds: order.items.map((i: any) => i.productId),
    });
    realtimeHub.broadcast({ type: 'purchase', purchaseOrderId: order.id });

    res.json({ message: 'Stock received successfully', data: result });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to receive stock' });
  }
});

router.post('/:id/payment', async (req: AuthRequest, res: Response) => {
  try {
    const order = await prisma.purchaseOrder.findUnique({ where: { id: req.params.id } });
    if (!order) throw createError(404, 'Purchase order not found');

    const { amount, method, reference, notes } = req.body;
    if (!amount || amount <= 0) throw createError(400, 'Valid payment amount is required');

    const payment = await prisma.supplierPayment.create({
      data: {
        supplierId: order.supplierId,
        purchaseOrderId: order.id,
        amount: parseFloat(amount),
        method: method || 'CASH',
        reference,
        notes,
      },
    });

    res.status(201).json({ message: 'Payment recorded', data: payment });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to record payment' });
  }
});

export default router;
