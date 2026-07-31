import { Router, Response } from 'express';
import prisma from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const heldBills = await prisma.heldBill.findMany({
      where: { status: 'HELD' },
      include: {
        items: true,
        customer: { select: { id: true, name: true } },
        user: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ data: heldBills });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch held bills', error: error.message });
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
    res.status(500).json({ message: 'Failed to fetch held bill', error: error.message });
  }
});

router.post('/', async (req: AuthRequest, res: Response) => {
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
          create: items.map((item: any) => ({
            productId: item.productId,
            name: item.name,
            sku: item.sku,
            quantity: item.quantity,
            unitPrice: item.price,
            totalAmount: item.price * item.quantity,
          })),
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
    res.status(500).json({ message: 'Failed to hold bill', error: error.message });
  }
});

router.delete('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;

    const heldBill = await prisma.heldBill.findUnique({ where: { id } });
    if (!heldBill) {
      return res.status(404).json({ message: 'Held bill not found' });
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
    res.status(500).json({ message: 'Failed to cancel held bill', error: error.message });
  }
});

export default router;
