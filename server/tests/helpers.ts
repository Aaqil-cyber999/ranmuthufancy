import bcrypt from 'bcryptjs';
import request from 'supertest';
import prisma from '../src/config/database';
import app from '../src/app';

// Every record created by the tests carries this marker so cleanup can find it.
export const PREFIX = `test-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
export const TEST_PASSWORD = 'TestPass123!';

export function tag(suffix: string) {
  return `${PREFIX}-${suffix}`;
}

export async function createUser(role: 'ADMIN' | 'STORE_MANAGER' | 'CASHIER', suffix = role.toLowerCase()) {
  const email = `${tag(suffix)}@example.com`;
  const password = TEST_PASSWORD;
  const user = await prisma.user.create({
    data: {
      email,
      password: await bcrypt.hash(password, 4),
      firstName: 'Test',
      lastName: role,
      role,
      isActive: true,
    },
  });
  return { user, email, password };
}

const tokenCache = new Map<string, string>();

// Login once per role per process (login rate limit is strict in production mode).
export async function getToken(role: 'ADMIN' | 'STORE_MANAGER' | 'CASHIER'): Promise<string> {
  const cached = tokenCache.get(role);
  if (cached) return cached;
  const { email, password } = await createUser(role);
  const res = await request(app).post('/api/auth/login').send({ email, password });
  if (res.status !== 200) {
    throw new Error(`Login failed for ${role}: ${res.status} ${JSON.stringify(res.body)}`);
  }
  tokenCache.set(role, res.body.data.accessToken);
  return res.body.data.accessToken as string;
}

export async function createProduct(overrides: Record<string, any> = {}, suffix: string) {
  return prisma.product.create({
    data: {
      name: tag(`product-${suffix}`),
      sku: tag(`sku-${suffix}`),
      barcode: tag(`barcode-${suffix}`),
      unit: 'pcs',
      costPrice: 5,
      sellingPrice: 10,
      stockQuantity: 10,
      minStockLevel: 0,
      isActive: true,
      isArchived: false,
      ...overrides,
    },
  });
}

export async function createSupplier(suffix: string) {
  return prisma.supplier.create({
    data: {
      name: tag(`supplier-${suffix}`),
      email: `${tag(suffix)}@example.com`,
      phone: '0000000000',
      isActive: true,
    },
  });
}

// Delete everything the tests created, in FK-safe order.
export async function cleanup() {
  await prisma.activityLog.deleteMany({ where: { user: { email: { startsWith: PREFIX } } } });
  await prisma.refreshToken.deleteMany({ where: { user: { email: { startsWith: PREFIX } } } });
  await prisma.heldBill.deleteMany({ where: { user: { email: { startsWith: PREFIX } } } });
  await prisma.return.deleteMany({ where: { user: { email: { startsWith: PREFIX } } } });
  await prisma.sale.deleteMany({ where: { user: { email: { startsWith: PREFIX } } } });
  await prisma.supplierPayment.deleteMany({ where: { supplier: { name: { startsWith: PREFIX } } } });
  await prisma.purchaseOrder.deleteMany({ where: { supplier: { name: { startsWith: PREFIX } } } });
  await prisma.supplier.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await prisma.stockMovement.deleteMany({ where: { product: { sku: { startsWith: PREFIX } } } });
  await prisma.product.deleteMany({ where: { sku: { startsWith: PREFIX } } });
  await prisma.customer.deleteMany({ where: { name: { startsWith: PREFIX } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
}
