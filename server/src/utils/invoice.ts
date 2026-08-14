import prisma from '../config/database';

export const generateInvoiceNumber = async (): Promise<string> => {
  const now = new Date();
  const datePart = now.getFullYear().toString() +
    (now.getMonth() + 1).toString().padStart(2, '0') +
    now.getDate().toString().padStart(2, '0');

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

  // Derive the next number from the highest invoice number issued today, not
  // from the count of today's sales. Deleting a sale (product/user cascade)
  // leaves a gap in the sequence; a count-based generator would then keep
  // producing an already-used number forever. MAX+1 always advances.
  const rows = await prisma.$queryRaw<{ maxInvoice: string | null }[]>`
    SELECT MAX("invoiceNumber") AS "maxInvoice"
    FROM "Sale"
    WHERE "createdAt" >= ${todayStart} AND "createdAt" < ${todayEnd}
      AND "invoiceNumber" LIKE ${`INV-${datePart}-%`}
  `;
  const maxInvoice = rows[0]?.maxInvoice;
  const lastSeq = maxInvoice ? parseInt(maxInvoice.split('-').pop() || '0', 10) : 0;
  const sequence = (lastSeq + 1).toString().padStart(4, '0');
  return `INV-${datePart}-${sequence}`;
};

export const generateOrderNumber = async (): Promise<string> => {
  const now = new Date();
  const datePart = now.getFullYear().toString() +
    (now.getMonth() + 1).toString().padStart(2, '0') +
    now.getDate().toString().padStart(2, '0');

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

  const rows = await prisma.$queryRaw<{ maxOrder: string | null }[]>`
    SELECT MAX("orderNumber") AS "maxOrder"
    FROM "PurchaseOrder"
    WHERE "createdAt" >= ${todayStart} AND "createdAt" < ${todayEnd}
      AND "orderNumber" LIKE ${`PO-${datePart}-%`}
  `;
  const maxOrder = rows[0]?.maxOrder;
  const lastSeq = maxOrder ? parseInt(maxOrder.split('-').pop() || '0', 10) : 0;
  const sequence = (lastSeq + 1).toString().padStart(4, '0');
  return `PO-${datePart}-${sequence}`;
};

export const generateReturnNumber = async (): Promise<string> => {
  const now = new Date();
  const datePart = now.getFullYear().toString() +
    (now.getMonth() + 1).toString().padStart(2, '0') +
    now.getDate().toString().padStart(2, '0');

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

  const rows = await prisma.$queryRaw<{ maxReturn: string | null }[]>`
    SELECT MAX("returnNumber") AS "maxReturn"
    FROM "Return"
    WHERE "createdAt" >= ${todayStart} AND "createdAt" < ${todayEnd}
      AND "returnNumber" LIKE ${`RET-${datePart}-%`}
  `;
  const maxReturn = rows[0]?.maxReturn;
  const lastSeq = maxReturn ? parseInt(maxReturn.split('-').pop() || '0', 10) : 0;
  const sequence = (lastSeq + 1).toString().padStart(4, '0');
  return `RET-${datePart}-${sequence}`;
};
