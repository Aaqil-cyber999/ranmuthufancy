import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import app from '../src/app';
import prisma from '../src/config/database';
import { getToken, createProduct, createSupplier, tag, cleanup } from './helpers';

describe('inventory and purchase concurrency', () => {
  afterAll(cleanup);

  it('concurrent partial receives never over-receive or double-restock', async () => {
    const token = await getToken('STORE_MANAGER');
    const supplier = await createSupplier('po');
    const product = await createProduct({ stockQuantity: 0, sellingPrice: 10 }, 'po-receive');

    const order = await prisma.purchaseOrder.create({
      data: {
        orderNumber: tag('PO-001'),
        supplierId: supplier.id,
        subtotal: 100,
        totalAmount: 100,
        status: 'ORDERED',
        items: {
          create: [{ productId: product.id, quantity: 10, unitCost: 10, totalAmount: 100 }],
        },
      },
    });

    const receive = () =>
      request(app)
        .put(`/api/purchases/${order.id}/receive`)
        .set('Authorization', `Bearer ${token}`)
        .send();

    const [a, b] = await Promise.all([receive(), receive()]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);

    const after = await prisma.product.findUnique({ where: { id: product.id } });
    expect(after?.stockQuantity).toBe(10);

    const orderAfter = await prisma.purchaseOrder.findUnique({
      where: { id: order.id },
      include: { items: true },
    });
    expect(orderAfter?.status).toBe('RECEIVED');
    expect(orderAfter?.items[0].receivedQty).toBe(10);
  });

  it('a partial receive is capped at the remaining quantity', async () => {
    const token = await getToken('STORE_MANAGER');
    const supplier = await createSupplier('po2');
    const product = await createProduct({ stockQuantity: 0, sellingPrice: 10 }, 'po-cap');

    const order = await prisma.purchaseOrder.create({
      data: {
        orderNumber: tag('PO-002'),
        supplierId: supplier.id,
        subtotal: 100,
        totalAmount: 100,
        status: 'ORDERED',
        items: {
          create: [{ productId: product.id, quantity: 10, unitCost: 10, totalAmount: 100 }],
        },
      },
    });

    const first = await request(app)
      .put(`/api/purchases/${order.id}/receive`)
      .set('Authorization', `Bearer ${token}`)
      .send({ receivedItems: [{ productId: product.id, quantity: 6 }] });
    expect(first.status).toBe(200);

    // Attempting 6 more is capped to the remaining 4.
    const second = await request(app)
      .put(`/api/purchases/${order.id}/receive`)
      .set('Authorization', `Bearer ${token}`)
      .send({ receivedItems: [{ productId: product.id, quantity: 6 }] });
    expect(second.status).toBe(200);

    const after = await prisma.product.findUnique({ where: { id: product.id } });
    expect(after?.stockQuantity).toBe(10);
  });

  it('adjustment cannot drive stock negative and is atomic', async () => {
    const token = await getToken('STORE_MANAGER');
    const product = await createProduct({ stockQuantity: 5 }, 'adj-atomic');

    const ok = await request(app)
      .post('/api/inventory/adjust')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: product.id, quantity: 3, type: 'MANUAL' });
    expect(ok.status).toBe(200);

    const afterOk = await prisma.product.findUnique({ where: { id: product.id } });
    expect(afterOk?.stockQuantity).toBe(8);

    const over = await request(app)
      .post('/api/inventory/adjust')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: product.id, quantity: -20, type: 'MANUAL' });
    expect(over.status).toBe(400);
    expect(over.body.message).toContain('negative stock');

    const afterOver = await prisma.product.findUnique({ where: { id: product.id } });
    expect(afterOver?.stockQuantity).toBe(8);
  });

  it('movements record the audit trail columns', async () => {
    const token = await getToken('STORE_MANAGER');
    const product = await createProduct({ stockQuantity: 10 }, 'audit-trail');

    await request(app)
      .post('/api/inventory/adjust')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: product.id, quantity: 4, type: 'MANUAL', notes: 'audit-test' });

    const movement = await prisma.stockMovement.findFirst({
      where: { productId: product.id, type: 'MANUAL' },
      orderBy: { createdAt: 'desc' },
    });
    expect(movement?.prevQuantity).toBe(10);
    expect(movement?.newQuantity).toBe(14);
  });

  it('transfer cannot exceed available stock', async () => {
    const token = await getToken('STORE_MANAGER');
    const product = await createProduct({ stockQuantity: 2 }, 'transfer-atomic');

    const over = await request(app)
      .post('/api/inventory/transfer')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: product.id, quantity: 5 });
    expect(over.status).toBe(400);
    expect(over.body.message).toContain('Insufficient stock');

    const after = await prisma.product.findUnique({ where: { id: product.id } });
    expect(after?.stockQuantity).toBe(2);
  });
});
