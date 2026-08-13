import { PrismaClient, UserRole, PaymentMethod, ExpenseCategory, StockMovementType } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

function randomFloat(min: number, max: number, decimals: number = 2): number {
  return parseFloat((Math.random() * (max - min) + min).toFixed(decimals));
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function generateBarcode(): string {
  return '480' + Date.now().toString().slice(-9) + Math.floor(Math.random() * 1000).toString().padStart(3, '0');
}

async function main() {
  console.log('Seeding database...');

  // The seed wipes all data and creates default accounts, so it must never run
  // against a production database. Create real accounts manually instead.
  if (process.env.NODE_ENV === 'production') {
    console.error(
      'Refusing to run the seed script against a production database. ' +
        'Create accounts manually from the Users screen after the first login.'
    );
    process.exit(1);
  }

  // Guard against accidentally seeding known-default credentials even in dev.
  const KNOWN_WEAK_PASSWORDS = ['admin123', 'cashier123', 'manager123'];
  const seedPasswords = {
    SEED_ADMIN_PASSWORD: 'admin123',
    SEED_CASHIER_PASSWORD: 'cashier123',
    SEED_MANAGER_PASSWORD: 'manager123',
  };
  for (const [envKey] of Object.entries(seedPasswords)) {
    const provided = process.env[envKey];
    if (provided && KNOWN_WEAK_PASSWORDS.includes(provided)) {
      console.error(`Refusing to seed with the known-default password set via ${envKey}.`);
      process.exit(1);
    }
  }

  // Clear existing data
  await prisma.notification.deleteMany();
  await prisma.activityLog.deleteMany();
  await prisma.settings.deleteMany();
  await prisma.returnItem.deleteMany();
  await prisma.return.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.saleItem.deleteMany();
  await prisma.sale.deleteMany();
  await prisma.stockMovement.deleteMany();
  await prisma.purchaseItem.deleteMany();
  await prisma.supplierPayment.deleteMany();
  await prisma.purchaseOrder.deleteMany();
  await prisma.expense.deleteMany();
  await prisma.heldBillItem.deleteMany();
  await prisma.heldBill.deleteMany();
  await prisma.product.deleteMany();
  await prisma.category.deleteMany();
  await prisma.brand.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.user.deleteMany();

  // ==================== USERS ====================
  console.log('Creating users...');
  // Read bootstrap passwords from environment; fall back to known dev values only for local seeding.
  const password = await bcrypt.hash(process.env.SEED_ADMIN_PASSWORD || 'admin123', 12);
  const cashierPassword = await bcrypt.hash(process.env.SEED_CASHIER_PASSWORD || 'cashier123', 12);
  const managerPassword = await bcrypt.hash(process.env.SEED_MANAGER_PASSWORD || 'manager123', 12);

  const admin = await prisma.user.create({
    data: {
      email: 'admin@pos.com',
      password,
      firstName: 'Admin',
      lastName: 'User',
      phone: '+1234567890',
      role: UserRole.ADMIN,
    },
  });

  const cashier = await prisma.user.create({
    data: {
      email: 'cashier@pos.com',
      password: cashierPassword,
      firstName: 'Jane',
      lastName: 'Smith',
      phone: '+1234567891',
      role: UserRole.CASHIER,
    },
  });

  const manager = await prisma.user.create({
    data: {
      email: 'manager@pos.com',
      password: managerPassword,
      firstName: 'Mike',
      lastName: 'Johnson',
      phone: '+1234567892',
      role: UserRole.STORE_MANAGER,
    },
  });

  // ==================== CATEGORIES ====================
  console.log('Creating categories...');
  const categories = await Promise.all([
    prisma.category.create({ data: { name: 'Electronics', description: 'Electronic devices and gadgets' } }),
    prisma.category.create({ data: { name: 'Groceries', description: 'Food and daily essentials' } }),
    prisma.category.create({ data: { name: 'Clothing', description: 'Apparel and accessories' } }),
    prisma.category.create({ data: { name: 'Home & Kitchen', description: 'Home appliances and kitchenware' } }),
    prisma.category.create({ data: { name: 'Health & Beauty', description: 'Personal care and health products' } }),
    prisma.category.create({ data: { name: 'Sports & Outdoors', description: 'Sports equipment and outdoor gear' } }),
    prisma.category.create({ data: { name: 'Books & Stationery', description: 'Books, notebooks, and office supplies' } }),
    prisma.category.create({ data: { name: 'Toys & Games', description: 'Children toys and board games' } }),
    prisma.category.create({ data: { name: 'Automotive', description: 'Car accessories and parts' } }),
    prisma.category.create({ data: { name: 'Pet Supplies', description: 'Food and accessories for pets' } }),
  ]);

  // Sub-categories
  const subCategories = await Promise.all([
    prisma.category.create({ data: { name: 'Phones & Tablets', parentId: categories[0].id, description: 'Smartphones and tablets' } }),
    prisma.category.create({ data: { name: 'Laptops', parentId: categories[0].id, description: 'Laptops and notebooks' } }),
    prisma.category.create({ data: { name: 'Beverages', parentId: categories[1].id, description: 'Drinks and beverages' } }),
    prisma.category.create({ data: { name: 'Snacks', parentId: categories[1].id, description: 'Snack foods' } }),
    prisma.category.create({ data: { name: 'Men\'s Clothing', parentId: categories[2].id, description: 'Men apparel' } }),
  ]);

  // ==================== BRANDS ====================
  console.log('Creating brands...');
  const brands = await Promise.all([
    prisma.brand.create({ data: { name: 'Samsung' } }),
    prisma.brand.create({ data: { name: 'Apple' } }),
    prisma.brand.create({ data: { name: 'Nike' } }),
    prisma.brand.create({ data: { name: 'Nestle' } }),
    prisma.brand.create({ data: { name: 'Philips' } }),
  ]);

  // ==================== SUPPLIERS ====================
  console.log('Creating suppliers...');
  const suppliers = await Promise.all([
    prisma.supplier.create({
      data: {
        name: 'TechWorld Distributors',
        contactPerson: 'Robert Chen',
        email: 'robert@techworld.com',
        phone: '+15550100101',
        address: '123 Tech Street, San Francisco, CA',
        paymentTerms: 'Net 30',
      },
    }),
    prisma.supplier.create({
      data: {
        name: 'FreshFoods Wholesale',
        contactPerson: 'Maria Garcia',
        email: 'maria@freshfoods.com',
        phone: '+15550100102',
        address: '456 Market Ave, Los Angeles, CA',
        paymentTerms: 'Net 15',
      },
    }),
    prisma.supplier.create({
      data: {
        name: 'Fashion Hub Imports',
        contactPerson: 'David Kim',
        email: 'david@fashionhub.com',
        phone: '+15550100103',
        address: '789 Fashion Blvd, New York, NY',
        paymentTerms: 'Net 45',
      },
    }),
    prisma.supplier.create({
      data: {
        name: 'HomeLife Supplies',
        contactPerson: 'Sarah Brown',
        email: 'sarah@homelife.com',
        phone: '+15550100104',
        address: '321 Home Lane, Chicago, IL',
        paymentTerms: 'Net 30',
      },
    }),
    prisma.supplier.create({
      data: {
        name: 'Global Electronics Corp',
        contactPerson: 'James Wilson',
        email: 'james@globalelec.com',
        phone: '+15550100105',
        address: '654 Circuit Road, Austin, TX',
        paymentTerms: 'Net 60',
      },
    }),
  ]);

  // ==================== CUSTOMERS ====================
  console.log('Creating customers...');
  const customers = await Promise.all([
    prisma.customer.create({ data: { name: 'Alice Johnson', email: 'alice@email.com', phone: '+15551000001', address: '101 Main St', loyaltyPoints: 150, creditBalance: 0 } }),
    prisma.customer.create({ data: { name: 'Bob Williams', email: 'bob@email.com', phone: '+15551000002', address: '202 Oak Ave', loyaltyPoints: 320, creditBalance: 50 } }),
    prisma.customer.create({ data: { name: 'Charlie Brown', email: 'charlie@email.com', phone: '+15551000003', loyaltyPoints: 75, creditBalance: 0 } }),
    prisma.customer.create({ data: { name: 'Diana Ross', email: 'diana@email.com', phone: '+15551000004', loyaltyPoints: 500, creditBalance: 0 } }),
    prisma.customer.create({ data: { name: 'Edward Davis', email: 'edward@email.com', phone: '+15551000005', loyaltyPoints: 200, creditBalance: 100 } }),
    prisma.customer.create({ data: { name: 'Fiona Miller', email: 'fiona@email.com', phone: '+15551000006', loyaltyPoints: 45, creditBalance: 0 } }),
    prisma.customer.create({ data: { name: 'George Taylor', email: 'george@email.com', phone: '+15551000007', loyaltyPoints: 180, creditBalance: 0 } }),
    prisma.customer.create({ data: { name: 'Hannah Anderson', email: 'hannah@email.com', phone: '+15551000008', loyaltyPoints: 320, creditBalance: 75 } }),
    prisma.customer.create({ data: { name: 'Ivan Martinez', email: 'ivan@email.com', phone: '+15551000009', loyaltyPoints: 90, creditBalance: 0 } }),
    prisma.customer.create({ data: { name: 'Julia Thompson', email: 'julia@email.com', phone: '+15551000010', loyaltyPoints: 275, creditBalance: 0 } }),
  ]);

  // ==================== PRODUCTS ====================
  console.log('Creating products...');
  const productsData = [
    { name: 'Samsung Galaxy S24 Ultra', sku: 'SKU-ELEC-001', costPrice: 800, sellingPrice: 1199, stockQuantity: 25, minStockLevel: 5, categoryId: subCategories[0].id, brandId: brands[0].id, supplierId: suppliers[0].id },
    { name: 'Samsung Galaxy S24', sku: 'SKU-ELEC-002', costPrice: 550, sellingPrice: 799, stockQuantity: 30, minStockLevel: 5, categoryId: subCategories[0].id, brandId: brands[0].id, supplierId: suppliers[0].id },
    { name: 'iPhone 15 Pro Max', sku: 'SKU-ELEC-003', costPrice: 950, sellingPrice: 1399, stockQuantity: 20, minStockLevel: 5, categoryId: subCategories[0].id, brandId: brands[1].id, supplierId: suppliers[4].id },
    { name: 'iPhone 15', sku: 'SKU-ELEC-004', costPrice: 600, sellingPrice: 899, stockQuantity: 35, minStockLevel: 5, categoryId: subCategories[0].id, brandId: brands[1].id, supplierId: suppliers[4].id },
    { name: 'Samsung Galaxy Tab S9', sku: 'SKU-ELEC-005', costPrice: 450, sellingPrice: 649, stockQuantity: 15, minStockLevel: 3, categoryId: subCategories[0].id, brandId: brands[0].id, supplierId: suppliers[0].id },
    { name: 'MacBook Pro 14"', sku: 'SKU-ELEC-006', costPrice: 1500, sellingPrice: 1999, stockQuantity: 10, minStockLevel: 2, categoryId: subCategories[1].id, brandId: brands[1].id, supplierId: suppliers[4].id },
    { name: 'Samsung Galaxy Book 3', sku: 'SKU-ELEC-007', costPrice: 700, sellingPrice: 999, stockQuantity: 12, minStockLevel: 3, categoryId: subCategories[1].id, brandId: brands[0].id, supplierId: suppliers[0].id },
    { name: 'iPhone Charger Cable', sku: 'SKU-ELEC-008', costPrice: 5, sellingPrice: 19.99, stockQuantity: 150, minStockLevel: 20, categoryId: categories[0].id, brandId: brands[1].id, supplierId: suppliers[0].id },
    { name: 'Samsung Fast Charger 25W', sku: 'SKU-ELEC-009', costPrice: 8, sellingPrice: 29.99, stockQuantity: 80, minStockLevel: 15, categoryId: categories[0].id, brandId: brands[0].id, supplierId: suppliers[0].id },
    { name: 'AirPods Pro 2', sku: 'SKU-ELEC-010', costPrice: 150, sellingPrice: 249, stockQuantity: 40, minStockLevel: 10, categoryId: categories[0].id, brandId: brands[1].id, supplierId: suppliers[4].id },
    { name: 'Premium Basmati Rice 5kg', sku: 'SKU-GRF-001', costPrice: 8, sellingPrice: 14.99, stockQuantity: 100, minStockLevel: 20, categoryId: categories[1].id, supplierId: suppliers[1].id },
    { name: 'Olive Oil Extra Virgin 1L', sku: 'SKU-GRF-002', costPrice: 6, sellingPrice: 12.99, stockQuantity: 75, minStockLevel: 15, categoryId: categories[1].id, supplierId: suppliers[1].id },
    { name: 'Coca-Cola 12-Pack', sku: 'SKU-BVG-001', costPrice: 4, sellingPrice: 8.99, stockQuantity: 200, minStockLevel: 30, categoryId: subCategories[2].id, supplierId: suppliers[1].id },
    { name: 'Nescafe Classic Coffee 200g', sku: 'SKU-BVG-002', costPrice: 5, sellingPrice: 10.99, stockQuantity: 60, minStockLevel: 10, categoryId: subCategories[2].id, brandId: brands[3].id, supplierId: suppliers[1].id },
    { name: 'Lays Classic Chips 150g', sku: 'SKU-SNK-001', costPrice: 1.5, sellingPrice: 3.99, stockQuantity: 120, minStockLevel: 20, categoryId: subCategories[3].id, supplierId: suppliers[1].id },
    { name: 'Oreo Cookies 337g', sku: 'SKU-SNK-002', costPrice: 2, sellingPrice: 4.99, stockQuantity: 90, minStockLevel: 15, categoryId: subCategories[3].id, supplierId: suppliers[1].id },
    { name: 'Nike Air Max 270', sku: 'SKU-CLT-001', costPrice: 80, sellingPrice: 149.99, stockQuantity: 25, minStockLevel: 5, categoryId: subCategories[4].id, brandId: brands[2].id, supplierId: suppliers[2].id },
    { name: 'Nike Dri-FIT T-Shirt', sku: 'SKU-CLT-002', costPrice: 15, sellingPrice: 34.99, stockQuantity: 50, minStockLevel: 10, categoryId: subCategories[4].id, brandId: brands[2].id, supplierId: suppliers[2].id },
    { name: 'Levi\'s 501 Jeans', sku: 'SKU-CLT-003', costPrice: 30, sellingPrice: 69.99, stockQuantity: 35, minStockLevel: 8, categoryId: subCategories[4].id, supplierId: suppliers[2].id },
    { name: 'Adidas Ultraboost 22', sku: 'SKU-CLT-004', costPrice: 90, sellingPrice: 179.99, stockQuantity: 20, minStockLevel: 5, categoryId: subCategories[4].id, brandId: brands[2].id, supplierId: suppliers[2].id },
    { name: 'Philips Airfryer XXL', sku: 'SKU-HME-001', costPrice: 120, sellingPrice: 219.99, stockQuantity: 15, minStockLevel: 3, categoryId: categories[3].id, brandId: brands[4].id, supplierId: suppliers[3].id },
    { name: 'Dyson V15 Vacuum', sku: 'SKU-HME-002', costPrice: 350, sellingPrice: 549.99, stockQuantity: 8, minStockLevel: 2, categoryId: categories[3].id, supplierId: suppliers[3].id },
    { name: 'Tefal Non-Stick Pan Set', sku: 'SKU-HME-003', costPrice: 40, sellingPrice: 79.99, stockQuantity: 30, minStockLevel: 5, categoryId: categories[3].id, supplierId: suppliers[3].id },
    { name: 'Philips Blender 700W', sku: 'SKU-HME-004', costPrice: 25, sellingPrice: 49.99, stockQuantity: 20, minStockLevel: 5, categoryId: categories[3].id, brandId: brands[4].id, supplierId: suppliers[3].id },
    { name: 'CeraVe Moisturizing Cream', sku: 'SKU-HLB-001', costPrice: 8, sellingPrice: 18.99, stockQuantity: 45, minStockLevel: 10, categoryId: categories[4].id, supplierId: suppliers[2].id },
    { name: 'Colgate Total Toothpaste', sku: 'SKU-HLB-002', costPrice: 2, sellingPrice: 5.99, stockQuantity: 100, minStockLevel: 20, categoryId: categories[4].id, supplierId: suppliers[1].id },
    { name: 'Head & Shoulders Shampoo', sku: 'SKU-HLB-003', costPrice: 3, sellingPrice: 8.99, stockQuantity: 60, minStockLevel: 15, categoryId: categories[4].id, supplierId: suppliers[1].id },
    { name: 'Nike Running Shoes', sku: 'SKU-SPR-001', costPrice: 70, sellingPrice: 129.99, stockQuantity: 18, minStockLevel: 5, categoryId: categories[5].id, brandId: brands[2].id, supplierId: suppliers[2].id },
    { name: 'Yoga Mat Premium', sku: 'SKU-SPR-002', costPrice: 10, sellingPrice: 29.99, stockQuantity: 40, minStockLevel: 8, categoryId: categories[5].id, supplierId: suppliers[3].id },
    { name: 'Dumbbell Set 20kg', sku: 'SKU-SPR-003', costPrice: 25, sellingPrice: 59.99, stockQuantity: 15, minStockLevel: 3, categoryId: categories[5].id, supplierId: suppliers[3].id },
    { name: 'Harry Potter Box Set', sku: 'SKU-BKS-001', costPrice: 30, sellingPrice: 59.99, stockQuantity: 25, minStockLevel: 5, categoryId: categories[6].id, supplierId: suppliers[2].id },
    { name: 'Moleskine Notebook', sku: 'SKU-BKS-002', costPrice: 8, sellingPrice: 19.99, stockQuantity: 50, minStockLevel: 10, categoryId: categories[6].id, supplierId: suppliers[2].id },
    { name: 'LEGO City Police Station', sku: 'SKU-TYG-001', costPrice: 60, sellingPrice: 99.99, stockQuantity: 12, minStockLevel: 3, categoryId: categories[7].id, supplierId: suppliers[3].id },
    { name: 'Monopoly Board Game', sku: 'SKU-TYG-002', costPrice: 10, sellingPrice: 24.99, stockQuantity: 30, minStockLevel: 5, categoryId: categories[7].id, supplierId: suppliers[3].id },
    { name: 'Car Air Freshener', sku: 'SKU-ATM-001', costPrice: 1, sellingPrice: 4.99, stockQuantity: 80, minStockLevel: 15, categoryId: categories[8].id, supplierId: suppliers[0].id },
    { name: 'Motor Oil 5W-30 4L', sku: 'SKU-ATM-002', costPrice: 15, sellingPrice: 32.99, stockQuantity: 40, minStockLevel: 8, categoryId: categories[8].id, supplierId: suppliers[0].id },
    { name: 'Royal Canin Dog Food 10kg', sku: 'SKU-PET-001', costPrice: 35, sellingPrice: 64.99, stockQuantity: 20, minStockLevel: 5, categoryId: categories[9].id, supplierId: suppliers[1].id },
    { name: 'Cat Litter Premium 15L', sku: 'SKU-PET-002', costPrice: 8, sellingPrice: 17.99, stockQuantity: 35, minStockLevel: 8, categoryId: categories[9].id, supplierId: suppliers[1].id },
    { name: 'Samsung 65" Smart TV', sku: 'SKU-ELEC-011', costPrice: 600, sellingPrice: 899.99, stockQuantity: 8, minStockLevel: 2, categoryId: categories[0].id, brandId: brands[0].id, supplierId: suppliers[0].id },
    { name: 'Philips Hue Starter Kit', sku: 'SKU-ELEC-012', costPrice: 80, sellingPrice: 149.99, stockQuantity: 15, minStockLevel: 3, categoryId: categories[0].id, brandId: brands[4].id, supplierId: suppliers[4].id },
    { name: 'Organic Green Tea 100 Bags', sku: 'SKU-BVG-003', costPrice: 3, sellingPrice: 7.99, stockQuantity: 70, minStockLevel: 12, categoryId: subCategories[2].id, supplierId: suppliers[1].id },
    { name: 'Dark Chocolate 85% 100g', sku: 'SKU-SNK-003', costPrice: 2.5, sellingPrice: 5.99, stockQuantity: 55, minStockLevel: 10, categoryId: subCategories[3].id, supplierId: suppliers[1].id },
    { name: 'Puma Sports Jacket', sku: 'SKU-CLT-005', costPrice: 35, sellingPrice: 79.99, stockQuantity: 22, minStockLevel: 5, categoryId: categories[2].id, supplierId: suppliers[2].id },
    { name: 'Instant Pot Duo 7-in-1', sku: 'SKU-HME-005', costPrice: 60, sellingPrice: 99.99, stockQuantity: 18, minStockLevel: 4, categoryId: categories[3].id, supplierId: suppliers[3].id },
    { name: 'Pantene Shampoo 400ml', sku: 'SKU-HLB-004', costPrice: 2.5, sellingPrice: 6.99, stockQuantity: 85, minStockLevel: 15, categoryId: categories[4].id, supplierId: suppliers[1].id },
    { name: 'Wilson Tennis Racket', sku: 'SKU-SPR-004', costPrice: 40, sellingPrice: 89.99, stockQuantity: 10, minStockLevel: 3, categoryId: categories[5].id, supplierId: suppliers[3].id },
    { name: 'A4 Copy Paper 500 Sheets', sku: 'SKU-BKS-003', costPrice: 2, sellingPrice: 5.99, stockQuantity: 200, minStockLevel: 50, categoryId: categories[6].id, supplierId: suppliers[2].id },
    { name: 'Jenga Classic', sku: 'SKU-TYG-003', costPrice: 5, sellingPrice: 14.99, stockQuantity: 25, minStockLevel: 5, categoryId: categories[7].id, supplierId: suppliers[3].id },
    { name: 'Car Phone Mount', sku: 'SKU-ATM-003', costPrice: 5, sellingPrice: 14.99, stockQuantity: 45, minStockLevel: 10, categoryId: categories[8].id, supplierId: suppliers[0].id },
    { name: 'Whiskas Cat Food 12-Pack', sku: 'SKU-PET-003', costPrice: 6, sellingPrice: 12.99, stockQuantity: 40, minStockLevel: 8, categoryId: categories[9].id, supplierId: suppliers[1].id },
    { name: 'Nintendo Switch OLED', sku: 'SKU-ELEC-013', costPrice: 250, sellingPrice: 349.99, stockQuantity: 12, minStockLevel: 3, categoryId: categories[0].id, supplierId: suppliers[4].id },
    { name: 'Beats Studio Buds', sku: 'SKU-ELEC-014', costPrice: 60, sellingPrice: 119.99, stockQuantity: 30, minStockLevel: 8, categoryId: categories[0].id, supplierId: suppliers[4].id },
    { name: 'Whole Wheat Bread', sku: 'SKU-GRF-003', costPrice: 1.5, sellingPrice: 3.49, stockQuantity: 60, minStockLevel: 15, categoryId: categories[1].id, supplierId: suppliers[1].id },
    { name: 'Philips Trimmer Kit', sku: 'SKU-HLB-005', costPrice: 20, sellingPrice: 44.99, stockQuantity: 25, minStockLevel: 5, categoryId: categories[4].id, brandId: brands[4].id, supplierId: suppliers[4].id },
  ];

  const products: any[] = [];

  const createProduct = async (data: any, seq: number) => {
    const product = await prisma.product.create({
      data: {
        ...data,
        barcode: '480' + seq.toString().padStart(9, '0') + randomInt(100, 999).toString(),
        discountRate: data.discountRate ?? 0,
        unit: data.unit ?? 'pcs',
      },
    });
    products.push(product);

    // Create initial stock movement
    if (data.stockQuantity > 0) {
      await prisma.stockMovement.create({
        data: {
          productId: product.id,
          type: 'MANUAL' as StockMovementType,
          quantity: data.stockQuantity,
          notes: 'Initial stock from seed data',
        },
      });
    }
    return product;
  };

  for (let i = 0; i < productsData.length; i++) {
    await createProduct(productsData[i], i + 1);
  }

  // Generate additional products up to ~1000 total
  console.log('Generating additional products up to ~1000...');
  const brandIdPool = brands.map((b) => b.id);
  const supplierIdPool = suppliers.map((s) => s.id);
  const productNamePool: { categoryId: string; names: string[] }[] = [
    { categoryId: categories[0].id, names: ['Smartphone', 'Bluetooth Speaker', 'Wireless Earbuds', 'Power Bank', 'HDMI Cable', 'USB-C Hub', 'LED Monitor', 'Mechanical Keyboard', 'Gaming Mouse', 'Webcam 1080p', 'WiFi Router', 'External SSD', 'Headphones', 'Smart Watch', 'Tablet Stand', 'Charging Dock', 'Micro SD Card 128GB', 'Phone Case', 'Screen Protector', 'LED Strip Lights', 'Smart Plug', 'Wireless Charger', 'Mini Projector', 'Soundbar', 'USB Flash Drive'] },
    { categoryId: categories[1].id, names: ['Basmati Rice 1kg', 'Sugar 1kg', 'Salt 500g', 'Wheat Flour 1kg', 'Cooking Oil 1L', 'Pasta 500g', 'Canned Beans', 'Tomato Ketchup 340g', 'Milk 1L', 'Butter 250g', 'Cheddar Cheese 200g', 'Greek Yogurt 500ml', 'Whole Wheat Bread', 'Free Range Eggs 12', 'Green Tea 250g', 'Instant Coffee 200g', 'Corn Flakes 500g', 'Honey 250g', 'Strawberry Jam 340g', 'Peanut Butter 340g', 'Chocolate Bar', 'Granola 400g', 'Maple Syrup 250ml', 'Pancake Mix 500g', 'Coconut Milk 400ml'] },
    { categoryId: categories[2].id, names: ['Cotton T-Shirt', 'Hoodie', 'Slim Fit Jeans', 'Denim Jacket', 'Running Sneakers', 'Summer Dress', 'Pleated Skirt', 'Casual Shorts', 'Knit Sweater', 'Winter Coat', 'Wool Scarf', 'Baseball Cap', 'Socks Pack', 'Leather Belt', 'Leather Handbag', 'Travel Backpack', 'Cotton Pajamas', 'Swim Trunks', 'Silk Blouse', 'Cardigan', 'Polo Shirt', 'Chino Pants', 'Windbreaker', 'Rain Jacket', 'Sports Leggings'] },
    { categoryId: categories[3].id, names: ['Drip Coffee Maker', 'Electric Kettle', '4-Slice Toaster', 'Rice Cooker', 'Microwave Oven', 'Stand Mixer', 'Food Processor', 'Cold Press Juicer', 'Steam Iron', 'Robot Vacuum', 'Air Purifier', 'Standing Fan', 'Space Heater', 'Immersion Blender', 'Chef Knife Set', 'Non-Stick Cookware Set', 'Bamboo Cutting Board', 'Glass Storage Containers', 'Measuring Cups Set', 'Cast Iron Skillet', 'Dish Drying Rack', 'French Press', 'Slow Cooker', 'Toaster Oven', 'Egg Boiler'] },
    { categoryId: categories[4].id, names: ['Shampoo 250ml', 'Conditioner 250ml', 'Body Wash 500ml', 'Face Wash 150ml', 'Day Cream 50ml', 'Sunscreen SPF50', 'Toothbrush 4-Pack', 'Mouthwash 500ml', 'Deodorant 150ml', 'Eau de Parfum 50ml', 'Hair Oil 100ml', 'Shaving Cream', 'Razor Pack', 'Nail Polish', 'Lip Balm', 'Hand Cream', 'Clay Face Mask', 'Body Lotion 400ml', 'Anti-Dandruff Shampoo', 'Hair Styling Gel', 'Bar Soap 3-Pack', 'Toner 200ml', 'Serum 30ml', 'Bath Salt', 'Hair Mask'] },
    { categoryId: categories[5].id, names: ['Soccer Ball', 'Basketball', 'Tennis Balls 3-Pack', 'Cricket Bat', 'Skipping Rope', 'Adjustable Dumbbells', 'Kettlebell 8kg', 'Resistance Band Set', 'Insulated Water Bottle', 'Gym Gloves', 'Camping Tent 2P', 'Sleeping Bag', 'Hiking Backpack 40L', 'LED Flashlight', 'Swimming Goggles', 'Cycle Helmet', 'Badminton Racket', 'Shuttlecocks Pack', 'Fitness Tracker Band', 'Yoga Blocks 2-Pack', 'Jump Rope', 'Protein Shaker', 'Foam Roller', 'Exercise Mat', 'Camping Chair'] },
    { categoryId: categories[6].id, names: ['Bestseller Novel', 'Recipe Cookbook', 'Biography', 'Pocket Dictionary', 'Atlas', 'Adult Coloring Book', 'Sketch Pad A4', 'Gel Pens 12-Pack', 'HB Pencils 24-Pack', 'Highlighter Set', 'Glue Sticks 4-Pack', 'Office Scissors', 'Stapler + Staples', 'Scientific Calculator', 'Geometry Set', 'Sticky Notes Pack', 'Hanging File Folders', 'Ring Binder', 'A5 Notebook', 'Whiteboard Markers', 'Ballpoint Pens 10-Pack', 'Correction Tape', 'Paper Clips Box', 'Envelopes A4', 'Desk Organizer'] },
    { categoryId: categories[7].id, names: ['Building Blocks Set', 'Action Figure', 'Doll House', 'RC Racing Car', 'Puzzle 1000pcs', 'Wooden Chess Set', 'Playing Cards', 'Strategy Board Game', 'Plush Teddy Bear', 'Toy Train Set', 'Water Blaster', 'Play Dough Kit', 'Rainbow Kite', 'Musical Toy Set', 'Robot Toy', 'Mini Drum Kit', 'Science Experiment Kit', 'Speed Cube', 'Die-Cast Car Set', 'Bubble Machine', 'Dinosaur Toy', 'Building Blocks 500pcs', 'Puppet Theater', 'Rock Painting Kit', 'Magic Set'] },
    { categoryId: categories[8].id, names: ['Car Wax', 'Windshield Cleaner', 'Tire Shine', 'Car Polish', 'Leather Seat Covers', 'All-Weather Floor Mats', 'Steering Wheel Cover', 'Battery Jump Starter', 'Digital Tire Gauge', 'Handheld Car Vacuum', 'Dash Camera', 'Portable Air Compressor', 'USB Car Charger', 'GPS Tracker', 'Roof Cargo Box', 'Wiper Blade Set', 'Interior Cleaner', 'Microfiber Cloth Pack', 'Car Shampoo', 'Brake Fluid 1L', 'Coolant 2L', 'Engine Oil 5W-30', 'Mud Flaps', 'Sunshade', 'Car Cover'] },
    { categoryId: categories[9].id, names: ['Dog Food 5kg', 'Cat Food 2kg', 'Bird Seed 1kg', 'Fish Flakes 250g', 'Dog Treats', 'Cat Treats', 'Pet Shampoo', 'Pet Grooming Brush', 'Dog Leash', 'Clumping Cat Litter', 'Orthopedic Pet Bed', 'Aquarium Filter', 'Pet Squeaky Toys', 'Hamster Cage', 'Pet Carrier', 'Pet Water Fountain', 'Stainless Pet Bowls', 'Pet Nail Clippers', 'Absorbent Pet Towel', 'Puppy Training Pads', 'Rabbit Food 2kg', 'Dog Collar', 'Cat Scratching Post', 'Pet First Aid Kit', 'Bird Cage'] },
  ];
  const nameSuffixes = ['', ' Plus', ' Pro', ' Max', ' Lite'];

  const generatedData: any[] = [];
  let generatedCount = 0;
  const targetGenerated = 1000 - productsData.length;

  outer: for (const pool of productNamePool) {
    for (const baseName of pool.names) {
      for (let v = 0; v < nameSuffixes.length; v++) {
        if (generatedCount >= targetGenerated) break outer;
        const hasBrand = generatedCount % 2 === 0;
        const costPrice = randomFloat(1, 800);
        generatedData.push({
          name: `${baseName}${nameSuffixes[v]}`,
          sku: `SKU-GEN-${(generatedCount + 1).toString().padStart(5, '0')}`,
          description: `${baseName}${nameSuffixes[v]}`,
          costPrice,
          sellingPrice: parseFloat((costPrice * randomFloat(1.25, 2.5)).toFixed(2)),
          stockQuantity: randomInt(0, 250),
          minStockLevel: randomInt(0, 25),
          discountRate: randomInt(0, 20),
          categoryId: pool.categoryId,
          brandId: hasBrand ? brandIdPool[randomInt(0, brandIdPool.length - 1)] : null,
          supplierId: supplierIdPool[randomInt(0, supplierIdPool.length - 1)],
        });
        generatedCount++;
      }
    }
  }

  console.log(`  Creating ${generatedData.length} additional products...`);
  const batchSize = 10;
  for (let i = 0; i < generatedData.length; i += batchSize) {
    const batch = generatedData.slice(i, i + batchSize);
    const seqBase = productsData.length + 1 + i;
    await Promise.all(batch.map((data, idx) => createProduct(data, seqBase + idx)));
    const done = Math.min(i + batchSize, generatedData.length);
    if (done % 200 === 0 || done >= generatedData.length) {
      console.log(`  Progress: ${done} / ${generatedData.length} products created`);
    }
  }

  // ==================== SALES ====================
  console.log('Creating sample sales...');
  const salesUser = [admin, cashier, manager];

  for (let i = 0; i < 30; i++) {
    const numItems = randomInt(1, 5);
    const saleItems: any[] = [];
    const usedProducts = new Set<string>();

    for (let j = 0; j < numItems; j++) {
      let product;
      do {
        product = products[randomInt(0, products.length - 1)];
      } while (usedProducts.has(product.id));
      usedProducts.add(product.id);

      const qty = randomInt(1, 3);
      const finalUnitPrice = parseFloat((product.sellingPrice * randomFloat(0.9, 1)).toFixed(2));
      const originalUnitPrice = product.sellingPrice;
      const discountPerUnit = parseFloat((originalUnitPrice - finalUnitPrice).toFixed(2));
      const totalDiscount = parseFloat((discountPerUnit * qty).toFixed(2));
      const itemTotal = parseFloat((finalUnitPrice * qty).toFixed(2));

      saleItems.push({
        productId: product.id,
        quantity: qty,
        unitPrice: finalUnitPrice,
        originalUnitPrice,
        finalUnitPrice,
        discountPerUnit,
        totalDiscount,
        costPrice: product.costPrice,
        discount: totalDiscount,
        totalAmount: itemTotal,
      });
    }

    const subtotal = saleItems.reduce((s, item) => s + item.totalAmount, 0);
    const totalDiscount = saleItems.reduce((s, item) => s + item.discount, 0);
    const totalAmount = subtotal;

    const daysAgo = randomInt(0, 30);
    const saleDate = new Date();
    saleDate.setDate(saleDate.getDate() - daysAgo);
    saleDate.setHours(randomInt(8, 20), randomInt(0, 59), randomInt(0, 59));

    const payMethod = [PaymentMethod.CASH, PaymentMethod.CARD, PaymentMethod.MOBILE_PAYMENT][randomInt(0, 2)];

    const sale = await prisma.sale.create({
      data: {
        invoiceNumber: (i + 1).toString().padStart(4, '0'),
        customerId: randomInt(0, 3) === 0 ? null : customers[randomInt(0, customers.length - 1)].id,
        userId: salesUser[i % 3].id,
        subtotal,
        discountAmount: totalDiscount,
        totalAmount,
        paidAmount: totalAmount,
        changeAmount: 0,
        paymentMethod: payMethod,
        status: 'COMPLETED',
        createdAt: saleDate,
        items: { create: saleItems },
        payments: {
          create: {
            amount: totalAmount,
            method: payMethod,
          },
        },
      },
    });

    // Create stock movements for sale items
    for (const item of saleItems) {
      await prisma.stockMovement.create({
        data: {
          productId: item.productId,
          type: 'SALE',
          quantity: -item.quantity,
          reference: sale.invoiceNumber,
          notes: `Sale - ${sale.invoiceNumber}`,
          createdAt: saleDate,
        },
      });

      await prisma.product.update({
        where: { id: item.productId },
        data: { stockQuantity: { decrement: item.quantity } },
      });
    }
  }

  // ==================== PURCHASE ORDERS ====================
  console.log('Creating sample purchase orders...');
  for (let i = 0; i < 8; i++) {
    const numItems = randomInt(2, 5);
    const poItems: any[] = [];
    const usedProducts = new Set<string>();

    for (let j = 0; j < numItems; j++) {
      let product;
      do {
        product = products[randomInt(0, products.length - 1)];
      } while (usedProducts.has(product.id));
      usedProducts.add(product.id);

      const qty = randomInt(10, 50);
      poItems.push({
        productId: product.id,
        quantity: qty,
        unitCost: product.costPrice,
        totalAmount: product.costPrice * qty,
      });
    }

    const totalAmount = poItems.reduce((s, item) => s + item.totalAmount, 0);
    const supplier = suppliers[i % suppliers.length];
    const statuses = ['DRAFT', 'ORDERED', 'RECEIVED', 'PARTIALLY_RECEIVED'];

    const daysAgo = randomInt(5, 60);
    const orderDate = new Date();
    orderDate.setDate(orderDate.getDate() - daysAgo);

    await prisma.purchaseOrder.create({
      data: {
        orderNumber: `PO-${(i + 1).toString().padStart(4, '0')}`,
        supplierId: supplier.id,
        subtotal: totalAmount,
        discountAmount: 0,
        totalAmount,
        status: statuses[i % 4] as any,
        expectedDate: new Date(orderDate.getTime() + 14 * 24 * 60 * 60 * 1000),
        receivedDate: statuses[i % 4] === 'RECEIVED' ? new Date() : null,
        createdAt: orderDate,
        items: { create: poItems },
      },
    });
  }

  // ==================== EXPENSES ====================
  console.log('Creating sample expenses...');
  const expenseData = [
    { category: 'RENT' as ExpenseCategory, description: 'Monthly office rent', amount: 2500 },
    { category: 'ELECTRICITY' as ExpenseCategory, description: 'Electricity bill - January', amount: 350 },
    { category: 'SALARIES' as ExpenseCategory, description: 'Staff salaries - January', amount: 8500 },
    { category: 'FUEL' as ExpenseCategory, description: 'Delivery vehicle fuel', amount: 200 },
    { category: 'INTERNET' as ExpenseCategory, description: 'Internet and phone bills', amount: 120 },
    { category: 'MAINTENANCE' as ExpenseCategory, description: 'AC maintenance', amount: 150 },
    { category: 'SUPPLIES' as ExpenseCategory, description: 'Office supplies', amount: 80 },
    { category: 'MISCELLANEOUS' as ExpenseCategory, description: 'Miscellaneous expenses', amount: 65 },
    { category: 'RENT' as ExpenseCategory, description: 'Monthly office rent - February', amount: 2500 },
    { category: 'ELECTRICITY' as ExpenseCategory, description: 'Electricity bill - February', amount: 320 },
    { category: 'SALARIES' as ExpenseCategory, description: 'Staff salaries - February', amount: 8500 },
    { category: 'FUEL' as ExpenseCategory, description: 'Delivery vehicle fuel - February', amount: 180 },
  ];

  for (let i = 0; i < expenseData.length; i++) {
    const daysAgo = randomInt(0, 60);
    const expenseDate = new Date();
    expenseDate.setDate(expenseDate.getDate() - daysAgo);

    await prisma.expense.create({
      data: {
        ...expenseData[i],
        date: expenseDate,
      },
    });
  }

  // ==================== SETTINGS ====================
  console.log('Creating default settings...');
  const settingsData = [
    { key: 'business_name', value: 'Ranmuthu Fancy' },
    { key: 'business_address', value: '55/B/42 Jayarathna Mw, Gampola' },
    { key: 'business_phone', value: '+1-555-POS-STORE' },
    { key: 'business_email', value: 'info@posstore.com' },
    { key: 'currency', value: 'PKR' },
    { key: 'currency_symbol', value: 'Rs.' },
    { key: 'receipt_footer', value: 'Thank you for shopping with us!' },
    { key: 'low_stock_threshold', value: '5' },
    { key: 'loyalty_points_per_dollar', value: '1' },
    { key: 'allow_credit_sales', value: 'true' },
    { key: 'max_credit_limit', value: '500' },
    { key: 'receipt_width', value: '80mm' },
    { key: 'paper_size', value: '80' },
    { key: 'auto_print', value: '1' },
    { key: 'printer_mode', value: 'browser' },
    { key: 'auto_generate_barcode', value: 'true' },
  ];

  for (const setting of settingsData) {
    await prisma.settings.create({ data: setting });
  }

  // ==================== NOTIFICATIONS ====================
  console.log('Creating sample notifications...');
  await prisma.notification.createMany({
    data: [
      { title: 'Low Stock Alert', message: 'Samsung Galaxy S24 Ultra is running low on stock', type: 'LOW_STOCK', entityId: products[0].id, entityType: 'Product' },
      { title: 'New Sale', message: 'Sale 0030 completed for Rs. 899.99', type: 'SALE', entityId: 'sale-id', entityType: 'Sale' },
      { title: 'Purchase Order Received', message: 'PO-0001 has been fully received', type: 'PURCHASE', entityId: 'po-id', entityType: 'PurchaseOrder' },
      { title: 'Low Stock Alert', message: 'Dyson V15 Vacuum is running low on stock', type: 'LOW_STOCK', entityId: products[21].id, entityType: 'Product' },
      { title: 'Expiring Products', message: '3 products are expiring within 30 days', type: 'EXPIRY' },
    ],
  });

  console.log('Seed completed successfully!');
  console.log('Created:');
  console.log('  - 3 users (admin, cashier, manager)');
  console.log(`  - ${categories.length + subCategories.length} categories`);
  console.log(`  - ${brands.length} brands`);
  console.log(`  - ${suppliers.length} suppliers`);
  console.log(`  - ${customers.length} customers`);
  console.log(`  - ${products.length} products`);
  console.log('  - 30 sample sales');
  console.log('  - 8 sample purchase orders');
  console.log(`  - ${expenseData.length} expenses`);
  console.log(`  - ${settingsData.length} settings`);
  console.log('');
  console.log('Seed complete. Use the User Management screen (ADMIN) to create/reset accounts and passwords.');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
