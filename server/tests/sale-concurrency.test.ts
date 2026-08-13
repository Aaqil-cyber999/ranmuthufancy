import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import app from '../src/app';
import prisma from '../src/config/database';
import { getToken, createProduct, createUser, createSupplier, tag, cleanup } from './helpers';

const sell = (token: string, items: any[], paymentMethod = 'CASH') =>
  request(app)
    .post('/api/sales')
    .set('Authorization', `Bearer ${token}`)
    .send({ items, paymentMethod });

describe('sale concurrency and stock integrity', () => {
  afterAll(cleanup);

  it('two concurrent sales of the same last item: exactly one succeeds', async () => {
    const token = await getToken('CASHIER');
    const product = await createProduct({ stockQuantity: 1, sellingPrice: 10 }, 'last-item');
    const payload = { productId: product.id, quantity: 1, finalPrice: 10 };

    const [a, b] = await Promise.all([
      sell(token, [payload]),
      sell(token, [payload]),
    ]);

    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([201, 400]);

    const after = await prisma.product.findUnique({ where: { id: product.id } });
    expect(after?.stockQuantity).toBe(0);

    // Only one sale row exists for this product.
    const saleCount = await prisma.saleItem.count({ where: { productId: product.id } });
    expect(saleCount).toBe(1);

    const losing = a.status === 400 ? a : b;
    expect(losing.body.message).toContain('Insufficient stock');
  });

  it('two concurrent sales with enough stock both succeed (invoice numbers do not collide)', async () => {
    const token = await getToken('CASHIER');
    const product = await createProduct({ stockQuantity: 10, sellingPrice: 10 }, 'both-succeed');

    const [a, b] = await Promise.all([
      sell(token, [{ productId: product.id, quantity: 1, finalPrice: 10 }]),
      sell(token, [{ productId: product.id, quantity: 1, finalPrice: 10 }]),
    ]);

    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(a.body.data.invoiceNumber).not.toBe(b.body.data.invoiceNumber);

    const after = await prisma.product.findUnique({ where: { id: product.id } });
    expect(after?.stockQuantity).toBe(8);
  });

  it('a multi-item sale rolls back atomically if any item lacks stock', async () => {
    const token = await getToken('CASHIER');
    const inStock = await createProduct({ stockQuantity: 5, sellingPrice: 10 }, 'atomic-a');
    const outOfStock = await createProduct({ stockQuantity: 0, sellingPrice: 10 }, 'atomic-b');

    const res = await sell(token, [
      { productId: inStock.id, quantity: 5, finalPrice: 10 },
      { productId: outOfStock.id, quantity: 1, finalPrice: 10 },
    ]);

    expect(res.status).toBe(400);
    expect(res.body.message).toContain('Insufficient stock');

    // The in-stock product must NOT have been decremented, and no sale was created.
    const inStockAfter = await prisma.product.findUnique({ where: { id: inStock.id } });
    expect(inStockAfter?.stockQuantity).toBe(5);
    const saleItems = await prisma.saleItem.count({ where: { productId: inStock.id } });
    expect(saleItems).toBe(0);
    const movements = await prisma.stockMovement.count({ where: { productId: inStock.id, type: 'SALE' } });
    expect(movements).toBe(0);
  });

  it('duplicate product lines in one cart decrement stock by the combined quantity', async () => {
    const token = await getToken('CASHIER');
    const product = await createProduct({ stockQuantity: 5, sellingPrice: 10 }, 'dup-lines');

    const res = await sell(token, [
      { productId: product.id, quantity: 2, finalPrice: 10 },
      { productId: product.id, quantity: 3, finalPrice: 10 },
    ]);

    expect(res.status).toBe(201);
    const after = await prisma.product.findUnique({ where: { id: product.id } });
    expect(after?.stockQuantity).toBe(0);
  });

  it('final price above the product price is rejected', async () => {
    const token = await getToken('CASHIER');
    const product = await createProduct({ stockQuantity: 5, sellingPrice: 10 }, 'price-cap');
    const res = await sell(token, [{ productId: product.id, quantity: 1, finalPrice: 99 }]);
    expect(res.status).toBe(400);
    expect(res.body.message).toContain('cannot exceed original price');
    const after = await prisma.product.findUnique({ where: { id: product.id } });
    expect(after?.stockQuantity).toBe(5);
  });

  it('sale without auth is rejected (401)', async () => {
    const product = await createProduct({}, 'no-auth');
    const res = await request(app)
      .post('/api/sales')
      .send({ items: [{ productId: product.id, quantity: 1, finalPrice: 10 }], paymentMethod: 'CASH' });
    expect(res.status).toBe(401);
  });

  it('credit sale records a customer credit balance', async () => {
    const token = await getToken('CASHIER');
    const product = await createProduct({ stockQuantity: 5, sellingPrice: 25 }, 'credit-customer');
    const customer = await prisma.customer.create({
      data: { name: tag('customer-credit'), creditBalance: 0, loyaltyPoints: 0, isActive: true },
    });

    const res = await request(app)
      .post('/api/sales')
      .set('Authorization', `Bearer ${token}`)
      .send({
        customerId: customer.id,
        items: [{ productId: product.id, quantity: 2, finalPrice: 25 }],
        paymentMethod: 'CREDIT',
      });
    expect(res.status).toBe(201);

    const customerAfter = await prisma.customer.findUnique({ where: { id: customer.id } });
    expect(customerAfter?.creditBalance).toBe(50);
    expect(customerAfter?.loyaltyPoints).toBe(50);
  });
});
