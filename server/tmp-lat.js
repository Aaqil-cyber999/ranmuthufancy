const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  const hash = await bcrypt.hash('TestPass123!', 12);
  const user = await prisma.user.create({
    data: {
      email: 'tmp-lat@ranmuthu.com',
      password: hash,
      firstName: 'Tmp',
      lastName: 'Lat',
      role: 'ADMIN',
    },
  });
  const product = await prisma.product.findFirst({ where: { isActive: true }, orderBy: { createdAt: 'desc' } });
  console.log(JSON.stringify({ userId: user.id, productId: product ? product.id : null }, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
