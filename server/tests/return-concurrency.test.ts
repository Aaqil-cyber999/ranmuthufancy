import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import app from '../src/app';
import prisma from '../src/config/database';
import { getToken, createProduct, cleanup } from './helpers';

const returnItems = (token: string, saleId: string, productId: string, quantity: number) =>
  request(app)
    .post('/api/returns')
    .set('Authorization', `Bearer ${token}`)
    .send({ saleId, items: [{ productId, quantity, restock: true }], refundMethod: 'CASH' });

describe('return concurrency and stock restoration', () => {
  afterAll(cleanup);

  it('two concurrent full returns of the same sale: only one succeeds and stock is restored once', async () => {
    const token = await getToken('CASHIER');
    const product = await createProduct({ stockQuantity: 10, sellingPrice: 10 }, 'return-race');

    const sale = await request(app)
      .post('/api/sales')
      .set('Authorization', `Bearer ${token}`)
      .send({ items: [{ productId: product.id, quantity: 2, finalPrice: 10 }], paymentMethod: 'CASH' });
    expect(sale.status).toBe(201);
    const saleId = sale.body.data.id;

    const [a, b] = await Promise.all([
      returnItems(token, saleId, product.id, 2),
      returnItems(token, saleId, product.id, 2),
    ]);

    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([201, 400]);

    // Stock: 10 - 2 (sale) + 2 (one accepted return) = 10
    const after = await prisma.product.findUnique({ where: { id: product.id } });
    expect(after?.stockQuantity).toBe(10);

    const returnCount = await prisma.return.count({ where: { saleId } });
    expect(returnCount).toBe(1);

    const saleAfter = await prisma.sale.findUnique({ where: { id: saleId } });
    expect(saleAfter?.status).toBe('RETURNED');

    const losing = a.status === 400 ? a : b;
    expect(losing.body.message).toContain('available quantity');
  });

  it('partial return updates the sale status to PARTIALLY_RETURNED', async () => {
    const token = await getToken('CASHIER');
    const product = await createProduct({ stockQuantity: 10, sellingPrice: 10 }, 'return-partial');

    const sale = await request(app)
      .post('/api/sales')
      .set('Authorization', `Bearer ${token}`)
      .send({ items: [{ productId: product.id, quantity: 4, finalPrice: 10 }], paymentMethod: 'CASH' });
    const saleId = sale.body.data.id;

    const res = await returnItems(token, saleId, product.id, 1);
    expect(res.status).toBe(201);

    const saleAfter = await prisma.sale.findUnique({ where: { id: saleId } });
    expect(saleAfter?.status).toBe('PARTIALLY_RETURNED');
    const after = await prisma.product.findUnique({ where: { id: product.id } });
    expect(after?.stockQuantity).toBe(7); // 10 - 4 + 1
  });

  it('non-restocked returns do not restore sellable stock', async () => {
    const token = await getToken('CASHIER');
    const product = await createProduct({ stockQuantity: 10, sellingPrice: 10 }, 'return-damaged');

    const sale = await request(app)
      .post('/api/sales')
      .set('Authorization', `Bearer ${token}`)
      .send({ items: [{ productId: product.id, quantity: 3, finalPrice: 10 }], paymentMethod: 'CASH' });
    const saleId = sale.body.data.id;

    const res = await request(app)
      .post('/api/returns')
      .set('Authorization', `Bearer ${token}`)
      .send({ saleId, items: [{ productId: product.id, quantity: 3, restock: false, reason: 'DAMAGED' }], refundMethod: 'CASH' });
    expect(res.status).toBe(201);

    const after = await prisma.product.findUnique({ where: { id: product.id } });
    expect(after?.stockQuantity).toBe(7); // 10 - 3, no restock
  });
});
