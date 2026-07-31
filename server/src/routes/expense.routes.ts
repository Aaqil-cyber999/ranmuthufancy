import { Router, Response } from 'express';
import { body } from 'express-validator';
import prisma from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { validate } from '../middleware/validate';
import { createError } from '../middleware/errorHandler';
import { getPagination, getPaginationMeta, PaginationQuery } from '../utils/pagination';
import { EXPENSE_CATEGORIES } from '../config/constants';

const router = Router();
router.use(authenticate);

router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const { page, limit, skip, orderBy } = getPagination(req.query as PaginationQuery, 'date');
    const { category, dateFrom, dateTo } = req.query;

    const where: any = {};
    if (category) where.category = category;
    if (dateFrom || dateTo) {
      where.date = {};
      if (dateFrom) where.date.gte = new Date(dateFrom as string);
      if (dateTo) {
        const end = new Date(dateTo as string);
        end.setHours(23, 59, 59, 999);
        where.date.lte = end;
      }
    }

    const [expenses, total] = await Promise.all([
      prisma.expense.findMany({
        where,
        skip, take: limit, orderBy,
      }),
      prisma.expense.count({ where }),
    ]);

    const totalAmount = expenses.reduce((sum, e) => sum + e.amount, 0);

    res.json({
      data: expenses,
      pagination: getPaginationMeta(total, page, limit),
      summary: { totalAmount, count: total },
    });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch expenses', error: error.message });
  }
});

router.get('/summary', async (req: AuthRequest, res: Response) => {
  try {
    const { dateFrom, dateTo } = req.query;

    const where: any = {};
    if (dateFrom || dateTo) {
      where.date = {};
      if (dateFrom) where.date.gte = new Date(dateFrom as string);
      if (dateTo) {
        const end = new Date(dateTo as string);
        end.setHours(23, 59, 59, 999);
        where.date.lte = end;
      }
    }

    const byCategory = await prisma.$queryRaw`
      SELECT "category", SUM("amount") as "total", COUNT(*) as "count"
      FROM "Expense"
      WHERE (${dateFrom}::timestamp IS NULL OR "date" >= ${dateFrom}::timestamp)
      AND (${dateTo}::timestamp IS NULL OR "date" <= ${dateTo}::timestamp)
      GROUP BY "category"
      ORDER BY "total" DESC
    `;

    const total = (byCategory as any[]).reduce((sum: number, c: any) => sum + parseFloat(c.total), 0);

    res.json({
      data: {
        byCategory,
        totalExpenses: total,
        categoryCount: (byCategory as any[]).length,
      },
    });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch expense summary', error: error.message });
  }
});

router.get('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const expense = await prisma.expense.findUnique({ where: { id: req.params.id } });
    if (!expense) throw createError(404, 'Expense not found');
    res.json({ data: expense });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to fetch expense', error: error.message });
  }
});

router.post(
  '/',
  authorize('ADMIN', 'STORE_MANAGER'),
  [
    body('category').isIn(EXPENSE_CATEGORIES).withMessage('Valid expense category is required'),
    body('description').notEmpty().withMessage('Description is required'),
    body('amount').isFloat({ min: 0.01 }).withMessage('Amount must be positive'),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const { category, description, amount, date, receipt, notes } = req.body;

      const expense = await prisma.expense.create({
        data: {
          category,
          description,
          amount: parseFloat(amount),
          date: date ? new Date(date) : new Date(),
          receipt,
          notes,
        },
      });

      await prisma.activityLog.create({
        data: {
          userId: req.user!.id,
          action: 'CREATE',
          entity: 'Expense',
          entityId: expense.id,
          details: `Created expense: ${description} - ${amount}`,
        },
      });

      res.status(201).json({ message: 'Expense created', data: expense });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to create expense', error: error.message });
    }
  }
);

router.put(
  '/:id',
  authorize('ADMIN', 'STORE_MANAGER'),
  async (req: AuthRequest, res: Response) => {
    try {
      const expense = await prisma.expense.findUnique({ where: { id: req.params.id } });
      if (!expense) throw createError(404, 'Expense not found');

      const { category, description, amount, date, receipt, notes } = req.body;
      const updated = await prisma.expense.update({
        where: { id: req.params.id },
        data: {
          ...(category !== undefined && { category }),
          ...(description !== undefined && { description }),
          ...(amount !== undefined && { amount: parseFloat(amount) }),
          ...(date !== undefined && { date: new Date(date) }),
          ...(receipt !== undefined && { receipt }),
          ...(notes !== undefined && { notes }),
        },
      });

      res.json({ message: 'Expense updated', data: updated });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to update expense', error: error.message });
    }
  }
);

router.delete('/:id', authorize('ADMIN'), async (req: AuthRequest, res: Response) => {
  try {
    const expense = await prisma.expense.findUnique({ where: { id: req.params.id } });
    if (!expense) throw createError(404, 'Expense not found');

    await prisma.expense.delete({ where: { id: req.params.id } });
    res.json({ message: 'Expense deleted' });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to delete expense', error: error.message });
  }
});

export default router;
