import { Router, Response } from 'express';
import { body, query } from 'express-validator';
import prisma from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { validate } from '../middleware/validate';
import { createError } from '../middleware/errorHandler';
import { getPagination, getPaginationMeta, buildSearchWhere, PaginationQuery } from '../utils/pagination';
import { generateBarcodeString, generateBarcodeBuffer, generateUniqueBarcodeString } from '../utils/barcode';
import { txn } from '../utils/txn';
import { realtimeHub } from '../realtime/hub';

const router = Router();
router.use(authenticate);

router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const { page, limit, skip, orderBy } = getPagination(req.query as PaginationQuery);
    const { search, categoryId, brandId, supplierId, isActive, isArchived, minPrice, maxPrice, barcode } = req.query;

    const where: any = {};

    if (barcode) {
      where.barcode = barcode as string;
    } else if (search) {
      where.OR = buildSearchWhere(search as string, ['name', 'sku', 'barcode', 'description']).OR;
    }
    if (categoryId) where.categoryId = categoryId as string;
    if (brandId) where.brandId = brandId as string;
    if (supplierId) where.supplierId = supplierId as string;
    if (isActive !== undefined) where.isActive = isActive === 'true';
    if (isArchived !== undefined) where.isArchived = isArchived === 'true';
    if (minPrice || maxPrice) {
      where.sellingPrice = {};
      if (minPrice) where.sellingPrice.gte = parseFloat(minPrice as string);
      if (maxPrice) where.sellingPrice.lte = parseFloat(maxPrice as string);
    }

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: {
          category: { select: { id: true, name: true } },
          brand: { select: { id: true, name: true } },
          supplier: { select: { id: true, name: true } },
        },
        skip,
        take: limit,
        orderBy,
      }),
      prisma.product.count({ where }),
    ]);

    res.json({
      data: products,
      pagination: getPaginationMeta(total, page, limit),
    });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch products' });
  }
});

router.get('/low-stock', async (req: AuthRequest, res: Response) => {
  try {
    const products = await prisma.product.findMany({
      where: {
        isActive: true,
        isArchived: false,
        stockQuantity: { lte: prisma.product.fields.minStockLevel },
      },
      include: {
        category: { select: { id: true, name: true } },
        brand: { select: { id: true, name: true } },
      },
      orderBy: { stockQuantity: 'asc' },
    });

    const lowStockProducts = await prisma.$queryRaw`
      SELECT * FROM "Product"
      WHERE "isActive" = true AND "isArchived" = false
      AND "stockQuantity" <= "minStockLevel"
      ORDER BY "stockQuantity" ASC
    `;

    res.json({ data: lowStockProducts });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to fetch low stock products' });
  }
});

router.get('/export', async (req: AuthRequest, res: Response) => {
  try {
    const products = await prisma.product.findMany({
      where: { isActive: true, isArchived: false },
      include: {
        category: { select: { name: true } },
        brand: { select: { name: true } },
        supplier: { select: { name: true } },
      },
      orderBy: { name: 'asc' },
    });

    res.json({ data: products });
  } catch (error: any) {
    res.status(500).json({ message: 'Failed to export products' });
  }
});

router.get('/barcode/:id', async (req: AuthRequest, res: Response) => {
  try {
    const product = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!product) throw createError(404, 'Product not found');

    const buffer = await generateBarcodeBuffer(product.barcode);
    res.set('Content-Type', 'image/png');
    res.send(buffer);
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to generate barcode' });
  }
});

router.get('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const product = await prisma.product.findUnique({
      where: { id: req.params.id },
      include: {
        category: true,
        brand: true,
        supplier: { select: { id: true, name: true, phone: true, email: true } },
        stockMovements: {
          take: 10,
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!product) throw createError(404, 'Product not found');
    res.json({ data: product });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to fetch product' });
  }
});

router.post(
  '/',
  authorize('ADMIN', 'STORE_MANAGER', 'CASHIER'),
  [
    body('name').notEmpty().withMessage('Product name is required'),
    body('costPrice').isFloat({ min: 0 }).withMessage('Cost price must be a positive number'),
    body('sellingPrice').isFloat({ min: 0 }).withMessage('Selling price must be a positive number'),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const {
        name, description, costPrice, sellingPrice, sellingPrice2, discountRate, discountRate2,
        stockQuantity, minStockLevel, maxStockLevel, unit, batchNumber,
        expiryDate, image, categoryId, brandId, supplierId, barcode, sku,
      } = req.body;

      const productBarcode =
        barcode ||
        (await generateUniqueBarcodeString(async (v) => {
          const hit = await prisma.product.findUnique({ where: { barcode: v } });
          return !!hit;
        }));
      const productSku = sku || `SKU-${Date.now().toString(36).toUpperCase()}`;

      const existingBarcode = await prisma.product.findUnique({ where: { barcode: productBarcode } });
      if (existingBarcode) throw createError(409, 'Barcode already exists');

      const existingSku = await prisma.product.findUnique({ where: { sku: productSku } });
      if (existingSku) throw createError(409, 'SKU already exists');

      const product = await prisma.product.create({
        data: {
          name, sku: productSku, barcode: productBarcode, description,
          costPrice: parseFloat(costPrice), sellingPrice: parseFloat(sellingPrice),
          sellingPrice2: sellingPrice2 ? parseFloat(sellingPrice2) : null,
          discountRate: discountRate ? parseFloat(discountRate) : 0,
          discountRate2: discountRate2 ? parseFloat(discountRate2) : 0,
          stockQuantity: stockQuantity ? parseInt(stockQuantity) : 0,
          minStockLevel: minStockLevel ? parseInt(minStockLevel) : 5,
          maxStockLevel: maxStockLevel ? parseInt(maxStockLevel) : null,
          unit: unit || 'pcs',
          batchNumber,
          expiryDate: expiryDate ? new Date(expiryDate) : null,
          image,
          categoryId: categoryId || null, brandId: brandId || null, supplierId: supplierId || null,
        },
        include: {
          category: { select: { id: true, name: true } },
          brand: { select: { id: true, name: true } },
        },
      });

      if (stockQuantity && parseInt(stockQuantity) > 0) {
        await prisma.stockMovement.create({
          data: {
            productId: product.id,
            type: 'MANUAL',
            quantity: parseInt(stockQuantity),
            notes: 'Initial stock',
          },
        });
      }

      await prisma.activityLog.create({
        data: {
          userId: req.user!.id,
          action: 'CREATE',
          entity: 'Product',
          entityId: product.id,
          details: `Created product: ${product.name}`,
        },
      });

      realtimeHub.broadcast({ type: 'product', productIds: [product.id] });

      res.status(201).json({ message: 'Product created successfully', data: product });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to create product' });
    }
  }
);

router.put(
  '/:id',
  authorize('ADMIN', 'STORE_MANAGER', 'CASHIER'),
  [
    body('name').optional().notEmpty().withMessage('Name cannot be empty'),
    body('costPrice').optional().isFloat({ min: 0 }).withMessage('Cost price must be positive'),
    body('sellingPrice').optional().isFloat({ min: 0 }).withMessage('Selling price must be positive'),
  ],
  validate,
  async (req: AuthRequest, res: Response) => {
    try {
      const existing = await prisma.product.findUnique({ where: { id: req.params.id } });
      if (!existing) throw createError(404, 'Product not found');

      const {
        name, sku, barcode, description, costPrice, sellingPrice, sellingPrice2, discountRate, discountRate2,
        minStockLevel, maxStockLevel, unit, stockQuantity, batchNumber, expiryDate,
        image, categoryId, brandId, supplierId, isActive,
      } = req.body;

      const updateData: any = {};
      if (req.user!.role === 'CASHIER') {
        // Cashiers may only adjust stock quantities through the update
        // endpoint. Every other field is ignored so prices, names, and other
        // product settings can't be changed by a cashier, regardless of what a
        // client sends.
        if (stockQuantity !== undefined) updateData.stockQuantity = parseInt(stockQuantity);
      } else {
        if (name !== undefined) updateData.name = name;
        if (sku !== undefined) updateData.sku = sku;
        if (barcode !== undefined) updateData.barcode = barcode;
        if (description !== undefined) updateData.description = description;
        if (costPrice !== undefined) updateData.costPrice = parseFloat(costPrice);
        if (sellingPrice !== undefined) updateData.sellingPrice = parseFloat(sellingPrice);
        if (sellingPrice2 !== undefined) updateData.sellingPrice2 = sellingPrice2 ? parseFloat(sellingPrice2) : null;
        if (discountRate !== undefined) updateData.discountRate = parseFloat(discountRate);
        if (discountRate2 !== undefined) updateData.discountRate2 = parseFloat(discountRate2);
        if (minStockLevel !== undefined) updateData.minStockLevel = parseInt(minStockLevel);
        if (maxStockLevel !== undefined) updateData.maxStockLevel = maxStockLevel ? parseInt(maxStockLevel) : null;
        if (unit !== undefined) updateData.unit = unit;
        if (stockQuantity !== undefined) updateData.stockQuantity = parseInt(stockQuantity);
        if (batchNumber !== undefined) updateData.batchNumber = batchNumber;
        if (expiryDate !== undefined) updateData.expiryDate = expiryDate ? new Date(expiryDate) : null;
        if (image !== undefined) updateData.image = image;
        if (categoryId !== undefined) updateData.categoryId = categoryId || null;
        if (brandId !== undefined) updateData.brandId = brandId || null;
        if (supplierId !== undefined) updateData.supplierId = supplierId || null;
        if (isActive !== undefined) updateData.isActive = isActive;
      }

      const product = await prisma.product.update({
        where: { id: req.params.id },
        data: updateData,
        include: {
          category: { select: { id: true, name: true } },
          brand: { select: { id: true, name: true } },
        },
      });

      await prisma.activityLog.create({
        data: {
          userId: req.user!.id,
          action: 'UPDATE',
          entity: 'Product',
          entityId: product.id,
          details: `Updated product: ${product.name}`,
        },
      });

      realtimeHub.broadcast({ type: 'product', productIds: [product.id] });

      res.json({ message: 'Product updated successfully', data: product });
    } catch (error: any) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      res.status(500).json({ message: 'Failed to update product' });
    }
  }
);

router.delete('/:id', authorize('ADMIN', 'STORE_MANAGER'), async (req: AuthRequest, res: Response) => {
  try {
    const product = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!product) throw createError(404, 'Product not found');

    // Permanent delete: remove the product together with all records that
    // reference it (sales, purchases, returns, stock movements, held bills)
    // so no orphaned FK rows remain.
    await txn(async (tx) => {
      await tx.stockMovement.deleteMany({ where: { productId: product.id } });
      await tx.saleItem.deleteMany({ where: { productId: product.id } });
      await tx.returnItem.deleteMany({ where: { productId: product.id } });
      await tx.purchaseItem.deleteMany({ where: { productId: product.id } });
      await tx.heldBillItem.deleteMany({ where: { productId: product.id } });
      await tx.product.delete({ where: { id: product.id } });
    });

    await prisma.activityLog.create({
      data: {
        userId: req.user!.id,
        action: 'DELETE',
        entity: 'Product',
        entityId: req.params.id,
        details: `Deleted product: ${product.name}`,
      },
    });

    realtimeHub.broadcast({ type: 'product', productIds: [req.params.id] });

    res.json({ message: 'Product deleted permanently' });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to delete product' });
  }
});

router.post('/:id/duplicate', authorize('ADMIN', 'STORE_MANAGER'), async (req: AuthRequest, res: Response) => {
  try {
    const original = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!original) throw createError(404, 'Product not found');

    const newBarcode = await generateUniqueBarcodeString(async (v) => {
      const hit = await prisma.product.findUnique({ where: { barcode: v } });
      return !!hit;
    });
    const newSku = `SKU-${Date.now().toString(36).toUpperCase()}`;

    const duplicate = await prisma.product.create({
      data: {
        name: `${original.name} (Copy)`,
        sku: newSku,
        barcode: newBarcode,
        description: original.description,
        costPrice: original.costPrice,
        sellingPrice: original.sellingPrice,
        sellingPrice2: original.sellingPrice2,
        discountRate: original.discountRate,
        discountRate2: original.discountRate2,
        stockQuantity: 0,
        minStockLevel: original.minStockLevel,
        maxStockLevel: original.maxStockLevel,
        unit: original.unit,
        categoryId: original.categoryId,
        brandId: original.brandId,
        supplierId: original.supplierId,
      },
      include: {
        category: { select: { id: true, name: true } },
        brand: { select: { id: true, name: true } },
      },
    });

    realtimeHub.broadcast({ type: 'product', productIds: [duplicate.id, original.id] });

    res.status(201).json({ message: 'Product duplicated successfully', data: duplicate });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to duplicate product' });
  }
});

router.post('/bulk-import', authorize('ADMIN', 'STORE_MANAGER'), async (req: AuthRequest, res: Response) => {
  try {
    const { products } = req.body;
    if (!Array.isArray(products) || products.length === 0) {
      throw createError(400, 'Products array is required');
    }

    const existingBarcodes = await prisma.product.findMany({ select: { barcode: true } });
    const usedBarcodes = new Set(existingBarcodes.map((p) => p.barcode));

    const results = await txn(async (tx) => {
      const created = [];
      const errors = [];

      for (const item of products) {
        try {
          let barcode = item.barcode;
          if (!barcode) {
            do {
              barcode = generateBarcodeString();
            } while (usedBarcodes.has(barcode));
            usedBarcodes.add(barcode);
          }
          const sku = item.sku || `SKU-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6)}`;

          const product = await tx.product.create({
            data: {
              name: item.name,
              sku,
              barcode,
              description: item.description,
              costPrice: parseFloat(item.costPrice),
              sellingPrice: parseFloat(item.sellingPrice),
              sellingPrice2: item.sellingPrice2 ? parseFloat(item.sellingPrice2) : null,
              discountRate: item.discountRate ? parseFloat(item.discountRate) : 0,
              discountRate2: item.discountRate2 ? parseFloat(item.discountRate2) : 0,
              stockQuantity: item.stockQuantity ? parseInt(item.stockQuantity) : 0,
              minStockLevel: item.minStockLevel ? parseInt(item.minStockLevel) : 5,
              unit: item.unit || 'pcs',
              categoryId: item.categoryId,
              brandId: item.brandId,
              supplierId: item.supplierId,
            },
          });

          if (item.stockQuantity && parseInt(item.stockQuantity) > 0) {
            await tx.stockMovement.create({
              data: {
                productId: product.id,
                type: 'MANUAL',
                quantity: parseInt(item.stockQuantity),
                notes: 'Bulk import initial stock',
              },
            });
          }

          created.push(product);
        } catch (err: any) {
          errors.push({ item, error: err.message });
        }
      }

      return { created, errors };
    });

    realtimeHub.broadcast({ type: 'product', productIds: results.created.map((p: any) => p.id) });

    res.status(201).json({
      message: `Imported ${results.created.length} products`,
      data: results,
    });
  } catch (error: any) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    res.status(500).json({ message: 'Failed to import products' });
  }
});

export default router;
