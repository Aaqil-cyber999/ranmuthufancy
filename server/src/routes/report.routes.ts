import { Router, Response } from 'express';
import prisma from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { createError } from '../middleware/errorHandler';

const router = Router();
router.use(authenticate);
// Reports expose financial data — restricted to privileged roles (matches frontend gating).
router.use(authorize('ADMIN', 'STORE_MANAGER'));

router.get('/dashboard', async (req: AuthRequest, res: Response) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0, 23, 59, 59, 999);

    const [
      todaySales,
      monthlySales,
      totalProducts,
      totalCustomers,
      lowStockProducts,
      recentSales,
      topProducts,
      monthlyExpenses,
      totalStockValue,
    ] = await Promise.all([
      prisma.$queryRaw`
        SELECT COALESCE(COUNT(*), 0)::int as "count", COALESCE(SUM("totalAmount"), 0) as "revenue",
               COALESCE(SUM("subtotal"), 0) as "gross", COALESCE(SUM("discountAmount"), 0) as "discount"
        FROM "Sale" WHERE "createdAt" >= ${today} AND "createdAt" < ${tomorrow} AND "status" = 'COMPLETED'
      `,
      prisma.$queryRaw`
        SELECT COALESCE(COUNT(*), 0)::int as "count", COALESCE(SUM("totalAmount"), 0) as "revenue",
               COALESCE(SUM("subtotal"), 0) as "gross", COALESCE(SUM("discountAmount"), 0) as "discount"
        FROM "Sale" WHERE "createdAt" >= ${monthStart} AND "createdAt" <= ${monthEnd} AND "status" = 'COMPLETED'
      `,
      prisma.product.count({ where: { isActive: true, isArchived: false } }),
      prisma.customer.count({ where: { isActive: true } }),
      prisma.$queryRaw`SELECT * FROM "Product" WHERE "isActive" = true AND "isArchived" = false AND "stockQuantity" <= "minStockLevel" ORDER BY "stockQuantity" ASC LIMIT 10`,
      prisma.sale.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: { id: true, name: true } },
          user: { select: { firstName: true, lastName: true } },
        },
      }),
      prisma.$queryRaw`
        SELECT p."id", p."name", p."sku", SUM(si."quantity") as "totalQty", SUM(si."totalAmount") as "totalRevenue"
        FROM "SaleItem" si
        JOIN "Product" p ON si."productId" = p."id"
        JOIN "Sale" s ON si."saleId" = s."id"
        WHERE s."status" = 'COMPLETED'
        GROUP BY p."id", p."name", p."sku"
        ORDER BY "totalRevenue" DESC LIMIT 10
      `,
      prisma.$queryRaw`
        SELECT COALESCE(SUM("amount"), 0) as "total" FROM "Expense"
        WHERE "date" >= ${monthStart} AND "date" <= ${monthEnd}
      `,
      prisma.$queryRaw`
        SELECT COALESCE(SUM("stockQuantity" * "costPrice"), 0) as "total" FROM "Product"
        WHERE "isActive" = true AND "isArchived" = false
      `,
    ]);

    const profit = parseFloat((monthlySales as any)[0]?.revenue || '0') -
      parseFloat((monthlyExpenses as any)[0]?.total || '0');

    res.json({
      data: {
        todaySales: Array.isArray(todaySales) ? todaySales[0] : todaySales,
        monthlySales: Array.isArray(monthlySales) ? monthlySales[0] : monthlySales,
        profit,
        totalProducts,
        totalCustomers,
        lowStockProducts,
        recentSales,
        topProducts,
        monthlyExpenses: (monthlyExpenses as any)[0],
        totalStockValue: (totalStockValue as any)[0],
      },
    });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch dashboard data' });
  }
});

function getPeriodRange(period: string, dateFrom?: string, dateTo?: string) {
  const now = new Date();
  let start: Date;
  let groupBy: string;

  if (dateFrom && dateTo) {
    start = new Date(dateFrom);
    const end = new Date(dateTo);
    end.setHours(23, 59, 59, 999);
    const diffDays = (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24);
    groupBy = diffDays > 60 ? 'month' : 'day';
    return { start, end, groupBy };
  }

  switch (period) {
    case '7days':
      start = new Date(now); start.setDate(now.getDate() - 6); start.setHours(0, 0, 0, 0);
      groupBy = 'day';
      break;
    case '30days':
      start = new Date(now); start.setDate(now.getDate() - 29); start.setHours(0, 0, 0, 0);
      groupBy = 'day';
      break;
    case '90days':
      start = new Date(now); start.setDate(now.getDate() - 89); start.setHours(0, 0, 0, 0);
      groupBy = 'day';
      break;
    case '12months':
      start = new Date(now.getFullYear() - 1, now.getMonth(), 1); start.setHours(0, 0, 0, 0);
      groupBy = 'month';
      break;
    default:
      start = new Date(now); start.setDate(now.getDate() - 29); start.setHours(0, 0, 0, 0);
      groupBy = 'day';
  }

  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return { start, end, groupBy };
}

router.get('/sales', async (req: AuthRequest, res: Response) => {
  try {
    const { period = '30days', startDate, endDate } = req.query;
    const { start, end, groupBy } = getPeriodRange(period as string, startDate as string, endDate as string);

    const [salesData, returnsData] = await Promise.all([
      prisma.$queryRawUnsafe(`
        SELECT DATE_TRUNC('${groupBy}', "createdAt") as "period",
               COUNT(*)::int as "count",
               SUM("subtotal") as "gross",
               SUM("totalAmount") as "revenue",
               SUM("discountAmount") as "discount",
               SUM("paidAmount") as "collected"
        FROM "Sale"
        WHERE "createdAt" >= $1 AND "createdAt" <= $2 AND "status" = 'COMPLETED'
        GROUP BY DATE_TRUNC('${groupBy}', "createdAt")
        ORDER BY "period" ASC
      `, start, end),
      prisma.$queryRawUnsafe(`
        SELECT DATE_TRUNC('${groupBy}', "createdAt") as "period",
               COALESCE(SUM("totalAmount"), 0) as "returns"
        FROM "Return"
        WHERE "createdAt" >= $1 AND "createdAt" <= $2 AND "status" = 'COMPLETED'
        GROUP BY DATE_TRUNC('${groupBy}', "createdAt")
      `, start, end),
    ]);

    const returnsMap = new Map<string, number>();
    for (const row of returnsData as any[]) {
      returnsMap.set(new Date(row.period).toISOString(), parseFloat(row.returns || '0'));
    }

    const merged = (salesData as any[]).map((row) => {
      const periodKey = new Date(row.period).toISOString();
      const returns = returnsMap.get(periodKey) || 0;
      const revenue = parseFloat(row.revenue || '0');
      return {
        ...row,
        returns,
        net: Math.max(0, Math.round((revenue - returns) * 100) / 100),
      };
    });

    res.json({ data: merged });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch sales report' });
  }
});

router.get('/profit', async (req: AuthRequest, res: Response) => {
  try {
    const { period = '30days', startDate, endDate } = req.query;
    const { start, end, groupBy } = getPeriodRange(period as string, startDate as string, endDate as string);

    const profitData = await prisma.$queryRawUnsafe(`
      SELECT DATE_TRUNC('${groupBy}', s."createdAt") as "period",
             SUM(si."totalAmount") as "revenue",
             SUM(si."costPrice" * si."quantity") as "cogs",
             SUM(si."totalAmount") - SUM(si."costPrice" * si."quantity") as "profit"
      FROM "Sale" s
      JOIN "SaleItem" si ON s."id" = si."saleId"
      WHERE s."createdAt" >= $1 AND s."createdAt" <= $2 AND s."status" = 'COMPLETED'
      GROUP BY DATE_TRUNC('${groupBy}', s."createdAt")
      ORDER BY "period" ASC
    `, start, end);

    const summary = (profitData as any[]).reduce(
      (acc, row) => ({
        totalRevenue: acc.totalRevenue + parseFloat(row.revenue || '0'),
        totalCOGS: acc.totalCOGS + parseFloat(row.cogs || '0'),
        totalProfit: acc.totalProfit + parseFloat(row.profit || '0'),
      }),
      { totalRevenue: 0, totalCOGS: 0, totalProfit: 0 }
    );

    res.json({ data: profitData });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch profit report' });
  }
});

router.get('/inventory', async (req: AuthRequest, res: Response) => {
  try {
    const inventory = await prisma.$queryRaw`
      SELECT p."id", p."name", p."sku", p."barcode", p."costPrice", p."sellingPrice",
             p."stockQuantity", p."minStockLevel",
             (p."stockQuantity" * p."costPrice") as "stockValue",
             c."name" as "category", b."name" as "brand"
      FROM "Product" p
      LEFT JOIN "Category" c ON p."categoryId" = c."id"
      LEFT JOIN "Brand" b ON p."brandId" = b."id"
      WHERE p."isActive" = true AND p."isArchived" = false
      ORDER BY p."name" ASC
    `;

    const summary = (inventory as any[]).reduce(
      (acc, item) => ({
        totalProducts: acc.totalProducts + 1,
        totalStockValue: acc.totalStockValue + parseFloat(item.stockValue || '0'),
        totalRetailValue: acc.totalRetailValue + (item.sellingPrice * item.stockQuantity),
        lowStockCount: acc.lowStockCount + (item.stockQuantity <= item.minStockLevel ? 1 : 0),
        outOfStockCount: acc.outOfStockCount + (item.stockQuantity === 0 ? 1 : 0),
      }),
      { totalProducts: 0, totalStockValue: 0, totalRetailValue: 0, lowStockCount: 0, outOfStockCount: 0 }
    );

    res.json({ data: { products: inventory, summary } });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch inventory report' });
  }
});

router.get('/cashflow', async (req: AuthRequest, res: Response) => {
  try {
    const { dateFrom, dateTo } = req.query;
    const start = dateFrom ? new Date(dateFrom as string) : new Date(new Date().setDate(new Date().getDate() - 30));
    const end = dateTo ? new Date(dateTo as string) : new Date();
    end.setHours(23, 59, 59, 999);

    const [salesInflow, supplierPayments, expenses] = await Promise.all([
      prisma.$queryRaw`
        SELECT DATE_TRUNC('day', "createdAt") as "period", SUM("paidAmount") as "amount"
        FROM "Sale" WHERE "createdAt" >= ${start} AND "createdAt" <= ${end} AND "status" = 'COMPLETED'
        GROUP BY DATE_TRUNC('day', "createdAt") ORDER BY "period" ASC
      `,
      prisma.$queryRaw`
        SELECT DATE_TRUNC('day', "createdAt") as "period", SUM("amount") as "amount"
        FROM "SupplierPayment" WHERE "createdAt" >= ${start} AND "createdAt" <= ${end}
        GROUP BY DATE_TRUNC('day', "createdAt") ORDER BY "period" ASC
      `,
      prisma.$queryRaw`
        SELECT DATE_TRUNC('day', "date") as "period", SUM("amount") as "amount"
        FROM "Expense" WHERE "date" >= ${start} AND "date" <= ${end}
        GROUP BY DATE_TRUNC('day', "date") ORDER BY "period" ASC
      `,
    ]);

    res.json({
      data: {
        inflow: salesInflow,
        outflow: {
          supplierPayments,
          expenses,
        },
      },
    });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch cashflow report' });
  }
});

router.get('/best-selling', async (req: AuthRequest, res: Response) => {
  try {
    const { limit = 20 } = req.query;

    const products = await prisma.$queryRaw`
      SELECT p."id", p."name", p."sku", p."sellingPrice", p."costPrice",
             SUM(si."quantity") as "totalSold", SUM(si."totalAmount") as "totalRevenue",
             SUM(si."totalAmount" - (si."costPrice" * si."quantity")) as "totalProfit"
      FROM "SaleItem" si
      JOIN "Product" p ON si."productId" = p."id"
      JOIN "Sale" s ON si."saleId" = s."id"
      WHERE s."status" = 'COMPLETED'
      GROUP BY p."id", p."name", p."sku", p."sellingPrice", p."costPrice"
      ORDER BY "totalSold" DESC
      LIMIT ${parseInt(limit as string)}
    `;

    res.json({ data: products });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch best selling products' });
  }
});

router.get('/slow-moving', async (req: AuthRequest, res: Response) => {
  try {
    const { days = 90, limit = 20 } = req.query;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - parseInt(days as string));

    const products = await prisma.$queryRaw`
      SELECT p."id", p."name", p."sku", p."stockQuantity", p."costPrice",
             COALESCE(SUM(si."quantity"), 0) as "totalSold",
             (p."stockQuantity" * p."costPrice") as "stockValue"
      FROM "Product" p
      LEFT JOIN "SaleItem" si ON p."id" = si."productId"
      LEFT JOIN "Sale" s ON si."saleId" = s."id" AND s."createdAt" >= ${cutoff} AND s."status" = 'COMPLETED'
      WHERE p."isActive" = true AND p."isArchived" = false
      GROUP BY p."id", p."name", p."sku", p."stockQuantity", p."costPrice"
      HAVING COALESCE(SUM(si."quantity"), 0) <= 3
      ORDER BY "totalSold" ASC, "stockValue" DESC
      LIMIT ${parseInt(limit as string)}
    `;

    res.json({ data: products });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch slow-moving products' });
  }
});

router.get('/sales-by-category', async (req: AuthRequest, res: Response) => {
  try {
    const { period = '30days', startDate, endDate } = req.query;
    const { start, end } = getPeriodRange(period as string, startDate as string, endDate as string);

    const categoryData = await prisma.$queryRawUnsafe(`
      SELECT c."name", SUM(si."totalAmount") as "total", SUM(si."quantity")::int as "itemsSold"
      FROM "SaleItem" si
      JOIN "Product" p ON si."productId" = p."id"
      JOIN "Category" c ON p."categoryId" = c."id"
      JOIN "Sale" s ON si."saleId" = s."id"
      WHERE s."createdAt" >= $1 AND s."createdAt" <= $2 AND s."status" = 'COMPLETED'
      GROUP BY c."id", c."name"
      ORDER BY "total" DESC
    `, start, end);

    res.json({ data: categoryData });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch sales by category' });
  }
});

router.get('/summary', async (req: AuthRequest, res: Response) => {
  try {
    const { period = '30days', startDate, endDate } = req.query;
    const { start, end } = getPeriodRange(period as string, startDate as string, endDate as string);

    const [salesSummary, expenseTotal, costSummary, returnTotal] = await Promise.all([
      prisma.$queryRawUnsafe(`
        SELECT COALESCE(SUM("subtotal"), 0) as "grossSales",
               COALESCE(SUM("totalAmount"), 0) as "totalSales",
               COALESCE(SUM("discountAmount"), 0) as "totalDiscount",
               COALESCE(SUM("paidAmount"), 0) as "totalCollected",
               COUNT(*)::int as "saleCount"
        FROM "Sale"
        WHERE "createdAt" >= $1 AND "createdAt" <= $2 AND "status" = 'COMPLETED'
      `, start, end),
      prisma.$queryRawUnsafe(`
        SELECT COALESCE(SUM("amount"), 0) as "expenses"
        FROM "Expense"
        WHERE "date" >= $1 AND "date" <= $2
      `, start, end),
      prisma.$queryRawUnsafe(`
        SELECT COALESCE(SUM(si."costPrice" * si."quantity"), 0) as "totalCost"
        FROM "SaleItem" si
        JOIN "Sale" s ON si."saleId" = s."id"
        WHERE s."createdAt" >= $1 AND s."createdAt" <= $2 AND s."status" = 'COMPLETED'
      `, start, end),
      prisma.$queryRawUnsafe(`
        SELECT COALESCE(SUM("totalAmount"), 0) as "returns"
        FROM "Return"
        WHERE "createdAt" >= $1 AND "createdAt" <= $2 AND "status" = 'COMPLETED'
      `, start, end),
    ]);

    const sales = (salesSummary as any)[0];
    const expenses = (expenseTotal as any)[0];
    const costs = (costSummary as any)[0];
    const returnsRow = (returnTotal as any)[0];

    const totalSales = parseFloat(sales.totalSales || '0');
    const totalCost = parseFloat(costs.totalCost || '0');
    const totalExpenses = parseFloat(expenses.expenses || '0');
    const totalReturns = parseFloat(returnsRow.returns || '0');
    const netSales = Math.max(0, Math.round((totalSales - totalReturns) * 100) / 100);
    const totalProfit = Math.round((totalSales - totalReturns - totalCost - totalExpenses) * 100) / 100;
    const profitMargin = totalSales > 0 ? (totalProfit / totalSales) * 100 : 0;

    res.json({
      data: {
        grossSales: parseFloat(sales.grossSales || '0'),
        totalSales,
        netSales,
        totalReturns,
        returns: totalReturns,
        totalCost,
        totalExpenses,
        totalProfit,
        profitMargin,
        totalDiscount: parseFloat(sales.totalDiscount || '0'),
        totalCollected: parseFloat(sales.totalCollected || '0'),
        productSales: totalSales,
        expenses: totalExpenses,
        saleCount: sales.saleCount,
      },
    });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch summary' });
  }
});

export default router;
