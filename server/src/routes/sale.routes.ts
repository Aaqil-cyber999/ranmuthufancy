import { Router, Response } from 'express';
import { body } from 'express-validator';
import prisma from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { createError } from '../middleware/errorHandler';
import { getPagination, getPaginationMeta, PaginationQuery } from '../utils/pagination';
import { generateInvoiceNumber } from '../utils/invoice';
import { withUniqueRetry } from '../utils/retry';
import { txn } from '../utils/txn';
import { realtimeHub } from '../realtime/hub';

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
        COALESCE(SUM("subtotal"), 0) as "grossSales",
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
    res.status(500).json({ message: 'Failed to fetch daily summary' });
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
    res.status(500).json({ message: 'Failed to fetch sales' });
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
    res.status(500).json({ message: 'Failed to fetch sale' });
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
          receiptFooter: settingsMap.receiptFooter || '',
          paperSize: settingsMap.paperSize || '80',
        },
        sale,
      },
    });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to generate receipt' });
  }
});

router.post(
  '/',
  [
    body('items').isArray({ min: 1 }).withMessage('At least one item is required'),
    body('items.*.productId').notEmpty().withMessage('Product ID is required'),
    body('items.*.quantity').isInt({ min: 1 }).withMessage('Quantity must be at least 1'),
    body('items.*.finalPrice').optional().isFloat({ min: 0 }).withMessage('Final price must be non-negative'),
    body('items.*.originalUnitPrice').optional().isFloat({ min: 0 }).withMessage('Original unit price must be non-negative'),
    body('paymentMethod').isIn(['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_PAYMENT', 'CREDIT']).withMessage('Valid payment method required'),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const {
        customerId, items, subtotal, discountAmount: reqDiscountAmount,
        totalAmount: reqTotalAmount, paidAmount, paymentMethod, notes,
      } = req.body;

      const productIds = items.map((i: any) => i.productId);
      // Fetch everything the response needs in a single parallel batch (one
      // round trip) so the customer info and business header never become
      // serial queries after the transaction commits. The invoice number is
      // intentionally NOT generated here: it is derived from the highest number
      // issued today, so it is generated inside the retried transaction below
      // where a collision is retried with a fresh number.
      const [products, customer, settingsList] = await Promise.all([
        prisma.product.findMany({ where: { id: { in: productIds }, isActive: true } }),
        customerId
          ? prisma.customer.findUnique({
              where: { id: customerId },
              select: { id: true, name: true, phone: true },
            })
          : Promise.resolve(null),
        prisma.settings.findMany(),
      ]);
      const settingsMap = settingsList.reduce((acc, s) => ({ ...acc, [s.key]: s.value }), {} as Record<string, string>);
      const productMap = new Map(products.map(p => [p.id, p]));

      // Validate products exist and compute line items in memory (pricing snapshot).
      const saleItemsData: any[] = [];
      let computedSubtotal = 0;
      let computedDiscountAmount = 0;

      for (const item of items) {
        const product = productMap.get(item.productId);
        if (!product) throw createError(404, `Product with ID ${item.productId} not found or inactive`);

        const maxAllowedPrice = Math.max(product.sellingPrice, product.sellingPrice2 ?? product.sellingPrice);
        const originalUnitPrice = item.originalUnitPrice != null ? Number(item.originalUnitPrice) : product.sellingPrice;
        let finalUnitPrice = item.finalPrice !== undefined && item.finalPrice !== null ? Number(item.finalPrice) : originalUnitPrice;
        if (originalUnitPrice > maxAllowedPrice) {
          throw createError(400, `Original price for ${product.name} cannot exceed max selling price (${maxAllowedPrice})`);
        }
        if (finalUnitPrice > originalUnitPrice) {
          throw createError(400, `Final price for ${product.name} cannot exceed original price (${originalUnitPrice})`);
        }
        if (finalUnitPrice < 0) {
          throw createError(400, `Final price for ${product.name} cannot be negative`);
        }

        const discountPerUnit = originalUnitPrice - finalUnitPrice;
        const totalDiscount = discountPerUnit * item.quantity;
        const itemTotal = finalUnitPrice * item.quantity;

        computedSubtotal += originalUnitPrice * item.quantity;
        computedDiscountAmount += totalDiscount;

        saleItemsData.push({
          productId: product.id,
          quantity: item.quantity,
          unitPrice: finalUnitPrice,
          originalUnitPrice,
          finalUnitPrice,
          discountPerUnit,
          totalDiscount,
          costPrice: product.costPrice,
          discount: totalDiscount,
          totalAmount: itemTotal,
        });
      }

      // Compute final amounts
      const finalSubtotal = subtotal || computedSubtotal;
      const finalDiscountAmount = reqDiscountAmount || computedDiscountAmount;
      const finalTotalAmount = reqTotalAmount || (finalSubtotal - finalDiscountAmount);
      const finalPaidAmount = paidAmount || finalTotalAmount;
      const finalChangeAmount = Math.max(0, finalPaidAmount - finalTotalAmount);

      const { sale, invoiceNumber } = await withUniqueRetry(async () => {
        return txn(async (tx) => {
          // Generate the invoice number inside the retried transaction. The
          // number is derived from the highest number issued today (MAX+1), so
          // two concurrent sales can read the same MAX and collide on the unique
          // invoiceNumber. Regenerating on each retry gives the loser a fresh
          // number instead of re-failing on the same stale one.
          const invoiceNumber = await generateInvoiceNumber();

          // ==== CONCURRENCY GUARD ====
          // Atomically decrement stock only if the row still has enough quantity and is active.
          // The WHERE clause makes the database (not application code) decide who gets the stock.
          // Under two concurrent sales of the same last item, exactly one UPDATE matches the
          // guard and succeeds; the other matches zero rows and the sale is rolled back.
          // Quantities are aggregated per product: a duplicated line in the same cart must
          // decrement stock by the combined quantity (Postgres UPDATE...FROM updates each row once).
          const qtyByProduct = new Map<string, number>();
          for (const item of items) {
            qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.quantity);
          }
          const stockJson = JSON.stringify(
            [...qtyByProduct.entries()].map(([productId, qty]) => ({ product_id: productId, qty }))
          );

          // Atomically decrement stock AND write the audit movement in a single
          // statement (one round trip instead of two). Products that do not have
          // enough stock simply do not match the UPDATE guard and are rolled back.
          const updated: { productId: string }[] = await tx.$queryRaw`
            WITH updated AS (
              UPDATE "Product" p
              SET "stockQuantity" = p."stockQuantity" - s.qty, "updatedAt" = NOW()
              FROM (SELECT * FROM jsonb_to_recordset(${stockJson}::jsonb) AS x(product_id text, qty int)) s
              WHERE p."id" = s.product_id
                AND p."isActive" = true
                AND p."stockQuantity" >= s.qty
              RETURNING p."id" AS "productId", (p."stockQuantity" + s.qty) AS "prevQuantity", p."stockQuantity" AS "newQuantity", s.qty AS "qty"
            )
            INSERT INTO "StockMovement" ("id", "productId", "type", "quantity", "prevQuantity", "newQuantity", "reference", "notes", "createdAt")
            SELECT gen_random_uuid(), u."productId", 'SALE', -u."qty", u."prevQuantity", u."newQuantity", ${invoiceNumber}, ${`Sale - ${invoiceNumber}`}, NOW()
            FROM updated u
            RETURNING "productId"
          `;

          const updatedIds = new Set(updated.map((r) => r.productId));
          const failed = [...qtyByProduct.entries()].find(([productId]) => !updatedIds.has(productId));
          if (failed) {
            const product = productMap.get(failed[0]);
            throw createError(
              400,
              `Insufficient stock for ${product?.name || failed[0]}. ` +
                `Available: ${product?.stockQuantity ?? 0}, Requested: ${failed[1]}`
            );
          }

          // Create sale + line items + payment in ONE statement instead of
          // three separate Prisma inserts (Sale INSERT + SaleItem INSERT +
          // Payment INSERT) plus a read-back SELECT. The DB is a remote
          // Supabase pooler (~130ms per round trip), so merging statements
          // removes ~3 round trips from the transaction while keeping it fully
          // atomic: if any of the three inserts fails, all are rolled back.
          const itemsJson = JSON.stringify(
            saleItemsData.map((d) => ({
              product_id: d.productId,
              quantity: d.quantity,
              unit_price: d.unitPrice,
              original_unit_price: d.originalUnitPrice,
              final_unit_price: d.finalUnitPrice,
              discount_per_unit: d.discountPerUnit,
              total_discount: d.totalDiscount,
              cost_price: d.costPrice,
              discount: d.discount,
              total_amount: d.totalAmount,
            }))
          );

          const saleRows: { id: string; createdAt: Date }[] = await tx.$queryRaw`
            WITH new_sale AS (
              INSERT INTO "Sale" (
                "id", "invoiceNumber", "customerId", "userId", "subtotal",
                "discountAmount", "totalAmount", "paidAmount", "changeAmount",
                "paymentMethod", "paymentStatus", "status", "notes", "createdAt", "updatedAt"
              )
              VALUES (
                gen_random_uuid()::text, ${invoiceNumber}, ${customerId || null}, ${req.user!.id},
                ${finalSubtotal}, ${finalDiscountAmount}, ${finalTotalAmount}, ${finalPaidAmount},
                ${finalChangeAmount}, ${paymentMethod}::"PaymentMethod",
                ${finalPaidAmount >= finalTotalAmount ? 'PAID' : 'PARTIALLY_PAID'}::"PaymentStatus",
                'COMPLETED'::"OrderStatus", ${notes || null}, NOW(), NOW()
              )
              RETURNING "id", "createdAt"
            ),
            new_items AS (
              INSERT INTO "SaleItem" (
                "id", "saleId", "productId", "quantity", "returnedQty", "unitPrice",
                "originalUnitPrice", "finalUnitPrice", "discountPerUnit", "totalDiscount",
                "discountReason", "costPrice", "discount", "totalAmount"
              )
              SELECT
                gen_random_uuid()::text, ns."id", x."product_id", x."quantity", 0,
                x."unit_price", x."original_unit_price", x."final_unit_price",
                x."discount_per_unit", x."total_discount", NULL,
                x."cost_price", x."discount", x."total_amount"
              FROM jsonb_to_recordset(${itemsJson}::jsonb) AS x(
                product_id text, quantity int, unit_price float8, original_unit_price float8,
                final_unit_price float8, discount_per_unit float8, total_discount float8,
                cost_price float8, discount float8, total_amount float8
              )
              CROSS JOIN new_sale ns
              RETURNING 1
            ),
            new_payment AS (
              INSERT INTO "Payment" ("id", "saleId", "amount", "method", "reference", "createdAt")
              SELECT
                gen_random_uuid()::text, ns."id", ${finalPaidAmount},
                ${paymentMethod}::"PaymentMethod", ${req.body.paymentReference || null}, ns."createdAt"
              FROM new_sale ns
              RETURNING 1
            )
            SELECT "id", "createdAt" FROM new_sale
          `;

          const createdSale = saleRows[0];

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

          return { sale: createdSale, invoiceNumber };
        });
      });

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
          product: product
            ? { id: product.id, name: product.name, sku: product.sku, unit: product.unit }
            : null,
        };
      });

      const responsePayments = [{
        saleId: sale.id,
        amount: finalPaidAmount,
        method: paymentMethod,
        reference: req.body.paymentReference || null,
        createdAt: sale.createdAt,
      }];

      // Reuse the customer fetched up front (already resolved in parallel with
      // products and the invoice number), so the response needs no extra query.
      const customerInfo = customer;

      const business = {
        name: settingsMap.business_name || 'POS System',
        address: settingsMap.business_address || '',
        phone: settingsMap.business_phone || '',
        receiptFooter: settingsMap.receiptFooter || '',
        paperSize: settingsMap.paperSize || '80',
      };

      // Real-time: notify other POS clients that a sale completed (and which
      // products' stock moved). Clients re-fetch through the authenticated API.
      realtimeHub.broadcast({ type: 'sale', saleId: sale.id, productIds });

      res.status(201).json({
        message: 'Sale created successfully',
        data: {
          ...responseSale,
          items: enrichedItems,
          payments: responsePayments,
          customer: customerInfo,
          user: { firstName: req.user!.firstName, lastName: req.user!.lastName },
          business,
        },
      });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to create sale' });
    }
  }
);

export default router;
