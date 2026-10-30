export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 1000;

export const ROLES = {
  ADMIN: 'ADMIN' as const,
  CASHIER: 'CASHIER' as const,
  STORE_MANAGER: 'STORE_MANAGER' as const,
};

export const ORDER_STATUS = {
  PENDING: 'PENDING' as const,
  COMPLETED: 'COMPLETED' as const,
  CANCELLED: 'CANCELLED' as const,
  RETURNED: 'RETURNED' as const,
  PARTIALLY_RETURNED: 'PARTIALLY_RETURNED' as const,
};

export const PAYMENT_STATUS = {
  PENDING: 'PENDING' as const,
  PAID: 'PAID' as const,
  PARTIALLY_PAID: 'PARTIALLY_PAID' as const,
  REFUNDED: 'REFUNDED' as const,
  CANCELLED: 'CANCELLED' as const,
};

export const PAYMENT_METHODS = {
  CASH: 'CASH' as const,
  CARD: 'CARD' as const,
  BANK_TRANSFER: 'BANK_TRANSFER' as const,
  MOBILE_PAYMENT: 'MOBILE_PAYMENT' as const,
  CREDIT: 'CREDIT' as const,
};

export const STOCK_MOVEMENT_TYPES = {
  PURCHASE: 'PURCHASE' as const,
  SALE: 'SALE' as const,
  RETURN: 'RETURN' as const,
  ADJUSTMENT: 'ADJUSTMENT' as const,
  TRANSFER_IN: 'TRANSFER_IN' as const,
  TRANSFER_OUT: 'TRANSFER_OUT' as const,
  DAMAGED: 'DAMAGED' as const,
  EXPIRED: 'EXPIRED' as const,
  MANUAL: 'MANUAL' as const,
};

export const PURCHASE_ORDER_STATUS = {
  DRAFT: 'DRAFT' as const,
  ORDERED: 'ORDERED' as const,
  RECEIVED: 'RECEIVED' as const,
  PARTIALLY_RECEIVED: 'PARTIALLY_RECEIVED' as const,
  CANCELLED: 'CANCELLED' as const,
};

export const EXPENSE_CATEGORIES = [
  'RENT', 'ELECTRICITY', 'SALARIES', 'FUEL',
  'INTERNET', 'MAINTENANCE', 'SUPPLIES', 'MISCELLANEOUS',
] as const;

export const LOW_STOCK_THRESHOLD = 5;
export const EXPIRING_DAYS_THRESHOLD = 30;
