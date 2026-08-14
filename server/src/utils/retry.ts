// Retries a callback when it fails with a unique-constraint violation.
// Prisma model operations surface these as P2002; raw $queryRaw statements
// surface the underlying Postgres error as P2010 with meta.code '23505'
// (unique_violation). Both are retried so MAX-based invoice/order/return
// number generation can recover from collisions under concurrent writes.
// Each retry re-invokes fn(), so generateInvoiceNumber() runs again and
// produces a fresh number rather than reusing the colliding one.
export async function withUniqueRetry<T>(fn: () => Promise<T>, retries = 3): Promise<T> {
  const isUniqueViolation = (error: any) =>
    error?.code === 'P2002' || (error?.code === 'P2010' && error?.meta?.code === '23505');

  let lastError: any;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      return await fn();
    } catch (error: any) {
      lastError = error;
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw lastError;
}
