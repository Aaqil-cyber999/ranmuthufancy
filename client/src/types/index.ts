export enum UserRole {
  ADMIN = 'ADMIN',
  MANAGER = 'MANAGER',
  CASHIER = 'CASHIER',
  INVENTORY = 'INVENTORY',
  STORE_MANAGER = 'STORE_MANAGER',
}

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  description?: string;
  parentId?: string;
  createdAt: string;
  updatedAt: string;
  _count?: { products: number };
}

export interface Brand {
  id: string;
  name: string;
  logo?: string;
  createdAt: string;
  updatedAt: string;
  _count?: { products: number };
}

export interface Supplier {
  id: string;
  name: string;
  contactPerson?: string;
  email?: string;
  phone: string;
  address?: string;
  paymentTerms?: string;
  notes?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  creditBalance: number;
  loyaltyPoints: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  description?: string;
  categoryId: string;
  category?: Category;
  brandId?: string;
  brand?: Brand;
  supplierId?: string;
  supplier?: Supplier;
  costPrice: number;
  sellingPrice: number;
  sellingPrice2?: number | null;
  stockQuantity: number;
  minStockLevel: number;
  unit: string;
  image?: string;
  isActive: boolean;
  isArchived: boolean;
  discountRate: number;
  discountRate2?: number;
  createdAt: string;
  updatedAt: string;
}

export interface SaleItem {
  id: string;
  productId: string;
  product?: Product;
  quantity: number;
  unitPrice: number;
  originalUnitPrice: number;
  finalUnitPrice: number;
  discountPerUnit: number;
  totalDiscount: number;
  discount: number;
  subtotal: number;
}

export interface Sale {
  id: string;
  invoiceNumber: string;
  customerId?: string;
  customer?: Customer;
  userId: string;
  user?: User;
  items: SaleItem[];
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  paidAmount: number;
  changeAmount: number;
  paymentMethod: string;
  paymentStatus: string;
  status: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReturnItem {
  id: string;
  productId: string;
  product?: Product;
  quantity: number;
  unitPrice: number;
  originalPrice: number;
  discountPerUnit: number;
  totalDiscount: number;
  refundAmount: number;
  totalAmount: number;
  reason?: string;
  restock: boolean;
}

export interface Return {
  id: string;
  returnNumber: string;
  saleId?: string;
  sale?: Sale;
  userId: string;
  user?: User;
  items: ReturnItem[];
  totalAmount: number;
  refundMethod: string;
  status: string;
  isManual: boolean;
  reason?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SearchableSaleItem extends SaleItem {
  alreadyReturned: number;
  availableToReturn: number;
}

export interface SearchableSale extends Sale {
  items: SearchableSaleItem[];
}

export interface PurchaseItem {
  id: string;
  productId: string;
  product?: Product;
  quantity: number;
  receivedQuantity: number;
  unitCost: number;
  discount: number;
  subtotal: number;
}

export interface PurchaseOrder {
  id: string;
  orderNumber: string;
  supplierId: string;
  supplier?: Supplier;
  items: PurchaseItem[];
  payments: SupplierPayment[];
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  status: string;
  expectedDate?: string;
  receivedDate?: string;
  notes?: string;
  invoiceNumber?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierPayment {
  id: string;
  purchaseOrderId: string;
  amount: number;
  method: string;
  reference?: string;
  createdAt: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  product?: Product;
  type: string;
  quantity: number;
  reference?: string;
  notes?: string;
  createdAt: string;
}

export interface Expense {
  id: string;
  description: string;
  amount: number;
  category: string;
  date: string;
  receipt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SettingsItem {
  id: string;
  key: string;
  value: string;
  updatedAt: string;
}

export interface Settings {
  [key: string]: string;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  entityId?: string;
  entityType?: string;
  createdAt: string;
}

// API Response Types
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

// Filter Types
export interface ProductFilters {
  search?: string;
  categoryId?: string;
  brandId?: string;
  minPrice?: number;
  maxPrice?: number;
  lowStock?: boolean;
  isActive?: boolean;
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface SaleFilters {
  search?: string;
  customerId?: string;
  userId?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  minAmount?: number;
  maxAmount?: number;
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  [key: string]: unknown;
}

export interface PurchaseFilters {
  search?: string;
  supplierId?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  [key: string]: unknown;
}

export interface ExpenseFilters {
  search?: string;
  category?: string;
  startDate?: string;
  endDate?: string;
  minAmount?: number;
  maxAmount?: number;
  page?: number;
  limit?: number;
  [key: string]: unknown;
}

export interface CustomerFilters {
  search?: string;
  isActive?: boolean;
  page?: number;
  limit?: number;
  [key: string]: unknown;
}

export interface SupplierFilters {
  search?: string;
  isActive?: boolean;
  page?: number;
  limit?: number;
  [key: string]: unknown;
}

export interface InventoryFilters {
  productId?: string;
  type?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}

// Form Types
export interface LoginFormData {
  email: string;
  password: string;
}

export interface SaleFormData {
  customerId?: string;
  items: {
    productId: string;
    quantity: number;
    finalPrice?: number;
    originalUnitPrice?: number;
  }[];
  paymentMethod: string;
  paidAmount: number;
  notes?: string;
}

export interface PurchaseFormData {
  supplierId: string;
  items: {
    productId: string;
    quantity: number;
    unitCost: number;
    discount: number;
  }[];
  expectedDate?: string;
  notes?: string;
}

export interface ReturnFormData {
  saleId?: string;
  items: {
    productId: string;
    quantity: number;
    reason?: string;
    restock: boolean;
  }[];
  refundMethod: string;
  notes?: string;
}

export interface ProductFormData {
  name: string;
  sku: string;
  barcode?: string;
  description?: string;
  categoryId: string;
  brandId?: string;
  costPrice: number;
  profitMargin?: number;
  sellingPrice: number;
  sellingPrice2?: number;
  stockQuantity: number;
  minStockLevel: number;
  unit: string;
  discountRate?: number;
  discountRate2?: number;
}

export interface ExpenseFormData {
  description: string;
  amount: number;
  category: string;
  date: string;
  notes?: string;
}

export interface HeldBillItem {
  id: string;
  productId: string;
  name: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
}

export interface HeldBill {
  id: string;
  referenceNumber: string;
  userId: string;
  customerId?: string;
  notes?: string;
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  status: 'HELD' | 'COMPLETED' | 'CANCELLED';
  items: HeldBillItem[];
  customer?: { id: string; name: string };
  user?: { id: string; firstName: string; lastName: string };
  createdAt: string;
  updatedAt: string;
}

// Dashboard Types
export interface DashboardData {
  todaySales: {
    count: number;
    revenue: string;
    discount: string;
  };
  monthlySales: {
    count: number;
    revenue: string;
    discount: string;
  };
  profit: number;
  totalProducts: number;
  totalCustomers: number;
  lowStockProducts: Product[];
  recentSales: {
    id: string;
    invoiceNumber: string;
    subtotal: string;
    discountAmount: string;
    totalAmount: string;
    paidAmount: string;
    status: string;
    createdAt: string;
    customer?: { name: string };
    user?: { firstName: string; lastName: string };
  }[];
  topProducts: {
    id: string;
    name: string;
    sku: string;
    totalQty: number;
    totalRevenue: number;
  }[];
  monthlyExpenses: {
    total: string;
  };
  totalStockValue: {
    total: string;
  };
}
