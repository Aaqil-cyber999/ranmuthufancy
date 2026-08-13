const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const sales = await prisma.sale.findMany({ orderBy: { invoiceNumber: 'desc' }, take: 10, select: { invoiceNumber: true, createdAt: true } });
  console.log(JSON.stringify(sales, null, 2));
  const count = await prisma.sale.count();
  console.log('total sales:', count);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
