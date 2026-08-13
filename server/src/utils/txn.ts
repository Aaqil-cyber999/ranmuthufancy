import prisma from '../config/database';
import { Prisma } from '@prisma/client';

// Interactive transactions on slow/remote connections can easily exceed Prisma's
// default 5 second transaction timeout (each statement is a separate round trip).
// Raise the limit so multi-statement transactions (sales, returns, stock
// adjustments) complete reliably even during lock contention.
export const txn = <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> =>
  prisma.$transaction(fn, { maxWait: 10000, timeout: 20000 });
