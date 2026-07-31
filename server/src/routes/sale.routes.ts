import { Router, Response } from 'express';
import { body } from 'express-validator';
import prisma from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { createError } from '../middleware/errorHandler';
import { getPagination, getPaginationMeta, PaginationQuery } from '../utils/pagination';
import { generateInvoiceNumber } from '../utils/invoice';

const router = Router();
router.use(authenticate);

router.get('/daily-summary', async (req: AuthRequest, res: Response) => {
  try {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const [summary] = await prisma.$queryRaw<any>`
      SELECT
        COUNT(*) as "totalTransactions",
        COALESCE(SUM("totalAmount"), 0) as "totalSales",
        COALESCE(SUM("discountAmount"), 0) as "totalDiscount",
        COALESCE(SUM("paidAmount"), 0) as "totalCollected",
        COALESCE(AVG("totalAmount"), 0) as "averageSale"
      FROM "Sale"
      WHERE "createdAt" >= ${todayStart} AND "createdAt" <= ${todayEnd}
      AND "status" = 'COMPLETED'
    `;

    const paymentBreakdown = await prisma.$queryRaw`
      SELECT "paymentMethod", COUNT(*) as "count", SUM("amount") as "total"
      FROM "Payment"
      WHERE "createdAt" >= ${todayStart} AND "createdAt" <= ${todayEnd}
      GROUP BY "paymentMethod"
    `;

    const topProducts = await prisma.$queryRaw`
      SELECT p."name", SUM(si."quantity") as "totalQty", SUM(si."totalAmount") as "totalRevenue"
      FROM "SaleItem" si
      JOIN "Sale" s ON si."saleId" = s."id"
      JOIN "Product" p ON si."productId" = p."id"
      WHERE s."createdAt" >= ${todayStart} AND s."createdAt" <= ${todayEnd}
      AND s."status" = 'COMPLETED'
      GROUP BY p."name"
      ORDER BY "totalQty" DESC
      LIMIT 5
    `;

    res.json({
      data: {
        summary: Array.isArray(summary) ? summary[0] : summary,
        paymentBreakdown,
        topProducts,
      },
    });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch daily summary', error: error.message });
  }
});

router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const { page, limit, skip, orderBy } = getPagination(req.query as PaginationQuery, 'createdAt');
    const { status, paymentMethod, customerId, userId, dateFrom, dateTo } = req.query;

    const where: any = {};
    if (status) where.status = status;
    if (paymentMethod) where.paymentMethod = paymentMethod;
    if (customerId) where.customerId = customerId;
    if (userId) where.userId = userId;
    if (dateFrom || dateTo) {
      where.createdAt = {};
      if (dateFrom) where.createdAt.gte = new Date(dateFrom as string);
      if (dateTo) {
        const end = new Date(dateTo as string);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    const [sales, total] = await Promise.all([
      prisma.sale.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true, phone: true } },
          user: { select: { id: true, firstName: true, lastName: true } },
          items: { include: { product: { select: { id: true, name: true, sku: true } } } },
          payments: true,
          _count: { select: { items: true, returns: true } },
        },
        skip, take: limit, orderBy,
      }),
      prisma.sale.count({ where }),
    ]);

    res.json({ data: sales, pagination: getPaginationMeta(total, page, limit) });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch sales', error: error.message });
  }
});

router.get('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const sale = await prisma.sale.findUnique({
      where: { id: req.params.id },
      include: {
        customer: true,
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
        items: {
          include: { product: { select: { id: true, name: true, sku: true, barcode: true } } },
        },
        payments: true,
        returns: {
          include: {
            items: {
              include: { product: { select: { id: true, name: true, sku: true } } },
            },
          },
        },
      },
    });
    if (!sale) throw createError(404, 'Sale not found');
    res.json({ data: sale });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to fetch sale', error: error.message });
  }
});

router.get('/:id/receipt', async (req: AuthRequest, res: Response) => {
  try {
    const sale = await prisma.sale.findUnique({
      where: { id: req.params.id },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        user: { select: { firstName: true, lastName: true } },
        items: {
          include: { product: { select: { name: true, unit: true } } },
        },
        payments: true,
      },
    });
    if (!sale) throw createError(404, 'Sale not found');

    const settings = await prisma.settings.findMany();
    const settingsMap = settings.reduce((acc, s) => ({ ...acc, [s.key]: s.value }), {} as Record<string, string>);

    res.json({
      data: {
        business: {
          name: settingsMap.business_name || 'POS System',
          address: settingsMap.business_address || '',
          phone: settingsMap.business_phone || '',
        },
        sale,
      },
    });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to generate receipt', error: error.message });
  }
});

router.post(
  '/',
  [
    body('items').isArray({ min: 1 }).withMessage('At least one item is required'),
    body('items.*.productId').notEmpty().withMessage('Product ID is required'),
    body('items.*.quantity').isInt({ min: 1 }).withMessage('Quantity must be at least 1'),
    body('paymentMethod').isIn(['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_PAYMENT', 'CREDIT']).withMessage('Valid payment method required'),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    const startTime = Date.now();
    try {
      const {
        customerId, items, subtotal, discountAmount: reqDiscountAmount,
        totalAmount: reqTotalAmount, paidAmount, changeAmount, paymentMethod, notes,
      } = req.body;

      // Parallelize product fetch and invoice generation (saves ~300ms)
      const t0 = Date.now();
      const productIds = items.map((i: any) => i.productId);
      const [products, invoiceNumber] = await Promise.all([
        prisma.product.findMany({ where: { id: { in: productIds }, isActive: true } }),
        generateInvoiceNumber(),
      ]);
      const productMap = new Map(products.map(p => [p.id, p]));
      console.log(`[TIMING] Fetch + invoice: ${Date.now() - t0}ms`);

      // Validate stock and compute line items in memory
      const saleItemsData: any[] = [];
      const stockMovementsData: any[] = [];
      let computedSubtotal = 0;
      let computedDiscountAmount = 0;

      for (const item of items) {
        const product = productMap.get(item.productId);
        if (!product) throw createError(404, `Product with ID ${item.productId} not found or inactive`);
        if (product.stockQuantity < item.quantity) {
          throw createError(400, `Insufficient stock for ${product.name}. Available: ${product.stockQuantity}, Requested: ${item.quantity}`);
        }

        const itemDiscount = item.discount || 0;
        const itemTotal = (product.sellingPrice * item.quantity) - itemDiscount;

        computedSubtotal += product.sellingPrice * item.quantity;
        computedDiscountAmount += itemDiscount;

        saleItemsData.push({
          productId: product.id,
          quantity: item.quantity,
          unitPrice: product.sellingPrice,
          costPrice: product.costPrice,
          discount: itemDiscount,
          totalAmount: itemTotal,
        });

        stockMovementsData.push({
          productId: product.id,
          type: 'SALE',
          quantity: -item.quantity,
        });
      }

      // Set reference for all stock movements
      for (const sm of stockMovementsData) {
        sm.reference = invoiceNumber;
        sm.notes = `Sale - ${invoiceNumber}`;
      }

      // Compute final amounts
      const finalSubtotal = subtotal || computedSubtotal;
      const finalDiscountAmount = reqDiscountAmount || computedDiscountAmount;
      const finalTotalAmount = reqTotalAmount || (finalSubtotal - finalDiscountAmount);
      const finalPaidAmount = paidAmount || finalTotalAmount;
      const finalChangeAmount = changeAmount || Math.max(0, finalPaidAmount - finalTotalAmount);

      // Execute transaction
      const t2 = Date.now();
      const sale = await prisma.$transaction(async (tx) => {
        // Combine stock update + movement in one raw SQL call (saves 1 round trip)
        const itemsJson = JSON.stringify(items.map((i: any) => ({
          product_id: i.productId,
          qty: i.quantity,
        })));
        await tx.$queryRawUnsafe(`
          WITH stock_data AS (
            SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(product_id text, qty int)
          ),
          updated AS (
            UPDATE "Product" p SET "stockQuantity" = p."stockQuantity" - s.qty, "updatedAt" = NOW()
            FROM stock_data s WHERE p."id" = s.product_id
          )
          INSERT INTO "public"."StockMovement" ("id", "productId", "type", "quantity", "reference", "notes", "createdAt")
          SELECT gen_random_uuid()::text, s.product_id, 'SALE'::"public"."StockMovementType", -s.qty, $2::text, 'Sale - ' || $2::text, NOW()
          FROM stock_data s
        `, itemsJson, invoiceNumber);

        // Create sale with nested items + payments (select only id - saves 1 round trip)
        const createdSale = await tx.sale.create({
          data: {
            invoiceNumber,
            customerId: customerId || null,
            userId: req.user!.id,
            subtotal: finalSubtotal,
            discountAmount: finalDiscountAmount,
            totalAmount: finalTotalAmount,
            paidAmount: finalPaidAmount,
            changeAmount: finalChangeAmount,
            paymentMethod,
            paymentStatus: finalPaidAmount >= finalTotalAmount ? 'PAID' : 'PARTIALLY_PAID',
            status: 'COMPLETED',
            notes,
            items: { create: saleItemsData },
            payments: {
              create: {
                amount: finalPaidAmount,
                method: paymentMethod,
                reference: req.body.paymentReference,
              },
            },
          },
          select: { id: true, createdAt: true },
        });

        // Combined customer update
        if (customerId) {
          const points = Math.floor(finalTotalAmount);
          const updateData: any = { loyaltyPoints: { increment: points } };
          if (paymentMethod === 'CREDIT') {
            updateData.creditBalance = { increment: finalTotalAmount };
          }
          await tx.customer.update({
            where: { id: customerId },
            data: updateData,
          });
        }

        return createdSale;
      });
      const t3 = Date.now();
      console.log(`[TIMING] Transaction: ${t3 - t2}ms`);

      // Activity log outside transaction (fire and forget)
      prisma.activityLog.create({
        data: {
          userId: req.user!.id,
          action: 'CREATE',
          entity: 'Sale',
          entityId: sale.id,
          details: `Created sale ${invoiceNumber} - Total: ${finalTotalAmount}`,
        },
      }).catch(() => {});

      // Construct response from pre-computed data (no DB round trips)
      const responseSale = {
        id: sale.id,
        invoiceNumber,
        customerId: customerId || null,
        userId: req.user!.id,
        subtotal: finalSubtotal,
        discountAmount: finalDiscountAmount,
        totalAmount: finalTotalAmount,
        paidAmount: finalPaidAmount,
        changeAmount: finalChangeAmount,
        paymentMethod,
        paymentStatus: finalPaidAmount >= finalTotalAmount ? 'PAID' : 'PARTIALLY_PAID',
        status: 'COMPLETED',
        notes: notes || null,
        createdAt: sale.createdAt,
        updatedAt: sale.createdAt,
      };

      const enrichedItems = saleItemsData.map((itemData) => {
        const product = productMap.get(itemData.productId);
        return {
          ...itemData,
          saleId: sale.id,
          product: product ? { id: product.id, name: product.name, sku: product.sku } : null,
        };
      });

      const responsePayments = [{
        saleId: sale.id,
        amount: finalPaidAmount,
        method: paymentMethod,
        reference: req.body.paymentReference || null,
        createdAt: sale.createdAt,
      }];

      console.log(`[TIMING] Total POST /sales (${items.length} items): ${Date.now() - startTime}ms`);

      res.status(201).json({
        message: 'Sale created successfully',
        data: { ...responseSale, items: enrichedItems, payments: responsePayments },
      });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to create sale', error: error.message });
    }
  }
);

router.post('/:id/return', async (req: AuthRequest, res: Response) => {
  try {
    const { items, reason } = req.body;

    const sale = await prisma.sale.findUnique({
      where: { id: req.params.id },
      include: { items: true },
    });
    if (!sale) throw createError(404, 'Sale not found');
    if (sale.status === 'RETURNED') throw createError(400, 'Sale already fully returned');
    if (sale.status !== 'COMPLETED') throw createError(400, 'Can only return completed sales');

    if (!items || !Array.isArray(items) || items.length === 0) {
      throw createError(400, 'Return items are required');
    }

    const result = await prisma.$transaction(async (tx) => {
      let totalReturnAmount = 0;
      const returnItemsData = [];

      for (const item of items) {
        const saleItem = sale.items.find((si) => si.productId === item.productId);
        if (!saleItem) throw createError(404, `Product ${item.productId} not found in sale`);

        if (item.quantity > saleItem.quantity) {
          throw createError(400, `Return quantity exceeds sold quantity for product`);
        }

        const itemReturnTotal = saleItem.unitPrice * item.quantity;
        totalReturnAmount += itemReturnTotal;

        returnItemsData.push({
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: saleItem.unitPrice,
          totalAmount: itemReturnTotal,
        });

        // Restore stock
        await tx.product.update({
          where: { id: item.productId },
          data: { stockQuantity: { increment: item.quantity } },
        });

        // Create stock movement
        await tx.stockMovement.create({
          data: {
            productId: item.productId,
            type: 'RETURN',
            quantity: item.quantity,
            reference: sale.invoiceNumber,
            notes: `Return for ${sale.invoiceNumber} - ${reason || 'No reason'}`,
          },
        });
      }

      const returnRecord = await tx.return.create({
        data: {
          saleId: sale.id,
          reason,
          totalAmount: totalReturnAmount,
          status: 'COMPLETED',
          items: { create: returnItemsData },
        },
        include: {
          items: { include: { product: { select: { id: true, name: true } } } },
        },
      });

      // Check if all items are returned
      const totalSoldQty = sale.items.reduce((sum, i) => sum + i.quantity, 0);
      const totalReturnedQty = items.reduce((sum: number, i: any) => sum + i.quantity, 0);

      const newStatus = totalReturnedQty >= totalSoldQty ? 'RETURNED' : 'PARTIALLY_RETURNED';
      const newPaymentStatus = totalReturnedQty >= totalSoldQty ? 'REFUNDED' : 'PARTIALLY_PAID';

      await tx.sale.update({
        where: { id: sale.id },
        data: {
          status: newStatus as any,
          paymentStatus: newPaymentStatus as any,
        },
      });

      return returnRecord;
    });

    res.status(201).json({ message: 'Return processed successfully', data: result });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to process return', error: error.message });
  }
});

export default router;
