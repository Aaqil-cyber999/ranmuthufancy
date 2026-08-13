import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import app from '../src/app';
import prisma from '../src/config/database';
import { getToken, createUser, createProduct, createSupplier, tag, TEST_PASSWORD, cleanup } from './helpers';

describe('role-based access control', () => {
  afterAll(cleanup);

  it('cashier cannot create products (403)', async () => {
    const token = await getToken('CASHIER');
    const res = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Nope', sku: tag('no-sku'), barcode: tag('no-bc'), costPrice: 1, sellingPrice: 2, unit: 'pcs', stockQuantity: 1 });
    expect(res.status).toBe(403);
  });

  it('cashier cannot create purchase orders (403)', async () => {
    const token = await getToken('CASHIER');
    const res = await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${token}`)
      .send({ supplierId: 'x', subtotal: 0, totalAmount: 0, items: [] });
    expect(res.status).toBe(403);
  });

  it('cashier can read products but not reports (403)', async () => {
    const token = await getToken('CASHIER');
    const products = await request(app).get('/api/products').set('Authorization', `Bearer ${token}`);
    expect(products.status).toBe(200);

    const reports = await request(app).get('/api/reports/summary').set('Authorization', `Bearer ${token}`);
    expect(reports.status).toBe(403);
  });

  it('store manager can create products (201)', async () => {
    const token = await getToken('STORE_MANAGER');
    const res = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Manager Product',
        sku: tag('sku-mgr'),
        barcode: tag('bc-mgr'),
        costPrice: 10,
        sellingPrice: 20,
        unit: 'pcs',
        stockQuantity: 5,
      });
    expect(res.status).toBe(201);
  });

  it('cashier cannot process a manual return (403)', async () => {
    const token = await getToken('CASHIER');
    const product = await createProduct({}, 'manual-return');
    const res = await request(app)
      .post('/api/returns')
      .set('Authorization', `Bearer ${token}`)
      .send({ items: [{ productId: product.id, quantity: 1 }], refundMethod: 'CASH' });
    expect(res.status).toBe(403);
  });

  it('cashier can only cancel their own held bills', async () => {
    const cashierToken = await getToken('CASHIER');
    const { email, password } = await createUser('CASHIER', 'billowner');
    const login = await request(app).post('/api/auth/login').send({ email, password });
    const ownerToken = login.body.data.accessToken as string;

    const product = await createProduct({}, 'held-bill');
    const hold = await request(app)
      .post('/api/held-bills')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ items: [{ productId: product.id, quantity: 2, price: 10 }] });
    expect(hold.status).toBe(201);
    const billId = hold.body.data.id;

    // Another cashier cannot cancel it.
    const denied = await request(app)
      .delete(`/api/held-bills/${billId}`)
      .set('Authorization', `Bearer ${cashierToken}`);
    expect(denied.status).toBe(403);

    // The owner can.
    const allowed = await request(app)
      .delete(`/api/held-bills/${billId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(allowed.status).toBe(200);
  });

  it('inventory adjust/transfer require privileged role', async () => {
    const token = await getToken('CASHIER');
    const product = await createProduct({}, 'adj-guard');
    const adjust = await request(app)
      .post('/api/inventory/adjust')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: product.id, quantity: 5, type: 'MANUAL' });
    expect(adjust.status).toBe(403);

    const transfer = await request(app)
      .post('/api/inventory/transfer')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: product.id, quantity: 1 });
    expect(transfer.status).toBe(403);
  });

  it('deactivated users are rejected by the auth middleware', async () => {
    const { user, email, password } = await createUser('ADMIN', 'disabled-mw');
    const login = await request(app).post('/api/auth/login').send({ email, password });
    expect(login.status).toBe(200);
    const token = login.body.data.accessToken as string;

    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });

    const res = await request(app).get('/api/products').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });
});
