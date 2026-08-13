import { Router, Response } from 'express';
import { body } from 'express-validator';
import prisma from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { createError } from '../middleware/errorHandler';

const router = Router();
router.use(authenticate);

// Cashiers only see and manage their own held bills; privileged roles see all.
const ownedWhere = (req: AuthRequest) =>
  req.user!.role === 'CASHIER' ? { status: 'HELD' as const, userId: req.user!.id } : { status: 'HELD' as const };

router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const heldBills = await prisma.heldBill.findMany({
      where: ownedWhere(req),
      include: {
        items: true,
        customer: { select: { id: true, name: true } },
        user: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ data: heldBills });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch held bills' });
  }
});

router.get('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const heldBill = await prisma.heldBill.findUnique({
      where: { id },
      include: {
        items: true,
        customer: { select: { id: true, name: true } },
        user: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    if (!heldBill) {
      return res.status(404).json({ message: 'Held bill not found' });
    }

    res.json({ data: heldBill });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch held bill' });
  }
});

router.post(
  '/',
  [
    body('items').isArray({ min: 1 }).withMessage('Cannot hold an empty bill'),
    body('items.*.productId').notEmpty().withMessage('Product ID is required'),
    body('items.*.quantity').isInt({ min: 1 }).withMessage('Quantity must be at least 1'),
    body('items.*.price').isFloat({ min: 0 }).withMessage('Price must be a non-negative number'),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { customerId, items, notes } = req.body;

    if (!items || items.length === 0) {
      return res.status(400).json({ message: 'Cannot hold an empty bill' });
    }

    const now = new Date();
    const datePart =
      now.getFullYear().toString() +
      (now.getMonth() + 1).toString().padStart(2, '0') +
      now.getDate().toString().padStart(2, '0');

    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

    const count = await prisma.heldBill.count({
      where: { createdAt: { gte: todayStart, lt: todayEnd } },
    });
    const sequence = (count + 1).toString().padStart(4, '0');
    const referenceNumber = `HB-${datePart}-${sequence}`;

    let subtotal = 0;

    const productIds: string[] = [...new Set<string>(items.map((item: any) => item.productId))];
    const products = await prisma.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, name: true, sku: true },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    for (const item of items) {
      const lineTotal = item.price * item.quantity;
      subtotal += lineTotal;
    }

    const totalAmount = subtotal;

    const heldBill = await prisma.heldBill.create({
      data: {
        referenceNumber,
        userId,
        customerId: customerId || null,
        notes: notes || null,
        subtotal,
        discountAmount: 0,
        totalAmount,
        status: 'HELD',
        items: {
          create: items.map((item: any) => {
            const product = productMap.get(item.productId);
            return {
              productId: item.productId,
              name: item.name ?? product?.name ?? '',
              sku: item.sku ?? product?.sku ?? '',
              quantity: item.quantity,
              unitPrice: item.price,
              totalAmount: item.price * item.quantity,
            };
          }),
        },
      },
      include: {
        items: true,
        customer: { select: { id: true, name: true } },
        user: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    res.status(201).json({ data: heldBill, message: 'Bill held successfully' });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to hold bill' });
  }
});

router.delete('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;

    const heldBill = await prisma.heldBill.findUnique({ where: { id } });
    if (!heldBill) {
      return res.status(404).json({ message: 'Held bill not found' });
    }

    // Cashiers can only cancel their own bills.
    if (req.user!.role === 'CASHIER' && heldBill.userId !== req.user!.id) {
      throw createError(403, 'You can only cancel your own held bills');
    }

    if (heldBill.status !== 'HELD') {
      return res.status(400).json({ message: 'Can only delete held bills' });
    }

    await prisma.heldBill.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });

    res.json({ message: 'Held bill cancelled' });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to cancel held bill' });
  }
});

export default router;
