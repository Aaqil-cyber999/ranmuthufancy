// Retries a callback when it fails with a unique-constraint violation (P2002).
// Used for invoice/order/return number generation which uses count-based sequences
// and can collide under concurrent writes.
export async function withUniqueRetry<T>(fn: () => Promise<T>, retries = 3): Promise<T> {
  let lastError: any;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      return await fn();
    } catch (error: any) {
      lastError = error;
      if (error?.code !== 'P2002') throw error;
    }
  }
  throw lastError;
}
