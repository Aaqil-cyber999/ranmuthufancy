import { Router } from 'express';
import authRoutes from './auth.routes';
import productRoutes from './product.routes';
import categoryRoutes from './category.routes';
import brandRoutes from './brand.routes';
import supplierRoutes from './supplier.routes';
import customerRoutes from './customer.routes';
import saleRoutes from './sale.routes';
import returnRoutes from './return.routes';
import purchaseRoutes from './purchase.routes';
import inventoryRoutes from './inventory.routes';
import expenseRoutes from './expense.routes';
import reportRoutes from './report.routes';
import notificationRoutes from './notification.routes';
import userRoutes from './user.routes';
import settingsRoutes from './settings.routes';
import heldBillRoutes from './heldBill.routes';

const router = Router();

router.use('/auth', authRoutes);
router.use('/products', productRoutes);
router.use('/categories', categoryRoutes);
router.use('/brands', brandRoutes);
router.use('/suppliers', supplierRoutes);
router.use('/customers', customerRoutes);
router.use('/sales', saleRoutes);
router.use('/returns', returnRoutes);
router.use('/purchases', purchaseRoutes);
router.use('/inventory', inventoryRoutes);
router.use('/expenses', expenseRoutes);
router.use('/reports', reportRoutes);
router.use('/notifications', notificationRoutes);
router.use('/users', userRoutes);
router.use('/settings', settingsRoutes);
router.use('/held-bills', heldBillRoutes);

export default router;
